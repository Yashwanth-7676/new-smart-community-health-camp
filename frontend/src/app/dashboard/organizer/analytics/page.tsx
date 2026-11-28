"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartContainer } from "@/components/data-display/ChartContainer";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { StatCard } from "@/components/ui/Cards";
import { Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { extractApiErrorMessage } from "@/services/api-client";
import {
  fetchOrganizerAnalytics,
  fetchOrganizerCamps,
} from "@/services/organizer.service";
import type { OrganizerAnalytics, OrganizerCampItem } from "@/types/organizer";

export default function OrganizerAnalyticsPage() {
  const { pushToast } = useToast();
  const [camps, setCamps] = useState<OrganizerCampItem[]>([]);
  const [campId, setCampId] = useState("");
  const [rangeDays, setRangeDays] = useState("14");
  const [analytics, setAnalytics] = useState<OrganizerAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchOrganizerCamps({ page_size: 50 })
      .then((res) => setCamps(res.items))
      .catch(() => {});
  }, []);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchOrganizerAnalytics({
        range_days: Number(rangeDays) || 14,
        camp_id: campId || undefined,
      });
      setAnalytics(data);
    } catch (err) {
      pushToast({
        title: "Failed to load camp analytics",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [rangeDays, campId, pushToast]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Camp Analytics &amp; Reports</h1>
        <p className="text-sm text-ink-secondary">
          Real operational registration, attendance rate, capacity utilization, and staff
          participation metrics across your camps.
        </p>
      </div>

      <GlassCard className="p-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Select
            label="Filter by Health Camp"
            placeholder="All Managed Camps"
            options={camps.map((c) => ({ value: c.id, label: c.title }))}
            value={campId}
            onChange={(e) => setCampId(e.target.value)}
          />
          <Select
            label="Registration Trend Window"
            options={[
              { value: "7", label: "Last 7 Days" },
              { value: "14", label: "Last 14 Days" },
              { value: "30", label: "Last 30 Days" },
              { value: "60", label: "Last 60 Days" },
            ]}
            value={rangeDays}
            onChange={(e) => setRangeDays(e.target.value)}
          />
        </div>
      </GlassCard>

      {loading ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : !analytics ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="Analytics Unavailable"
          description="Unable to load aggregate operational metrics right now."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label="Total Active Registrations"
              value={String(analytics.total_registrations)}
              supportingText="Scoped strictly to your organization"
            />
            <StatCard
              label="Verified Attended Patients"
              value={String(analytics.total_attended)}
              supportingText="Marked present in camp operations"
            />
            <StatCard
              label="Overall Attendance Rate"
              value={`${analytics.attendance_rate_percent}%`}
              supportingText="Attended vs active registrations"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <ChartContainer
              title="Registrations vs Attended by Camp"
              subtitle="Per-camp turnout and capacity tracking"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.camp_metrics}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="camp_title" tick={{ fill: "#A6B5C9", fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fill: "#A6B5C9", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0D1626",
                      border: "1px solid rgba(0,217,255,0.25)",
                      borderRadius: "12px",
                      color: "#F4F8FF",
                      fontSize: "12px",
                    }}
                  />
                  <Bar
                    dataKey="registrations"
                    name="Registered"
                    fill="#2563EB"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="attended"
                    name="Attended"
                    fill="#00D9FF"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>

            <ChartContainer
              title={`Daily Registration Velocity (${analytics.range_days}d)`}
              subtitle="Verified camp enrollment activity over time"
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.registration_trends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: "#A6B5C9", fontSize: 11 }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis allowDecimals={false} tick={{ fill: "#A6B5C9", fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0D1626",
                      border: "1px solid rgba(0,217,255,0.25)",
                      borderRadius: "12px",
                      color: "#F4F8FF",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    name="Registrations"
                    stroke="#00D9FF"
                    fill="rgba(0,217,255,0.2)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </ChartContainer>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <GlassCard className="space-y-3 p-5">
              <h2 className="font-display text-sm font-bold text-ink-primary">
                Doctor Participation Breakdown
              </h2>
              {analytics.doctor_participation.length === 0 ? (
                <p className="text-xs text-ink-muted">No doctor assignments yet.</p>
              ) : (
                analytics.doctor_participation.map((d) => (
                  <div
                    key={d.name}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                  >
                    <span className="font-medium text-ink-primary">{d.name}</span>
                    <span className="font-mono text-neon-cyan">{d.count} camp(s)</span>
                  </div>
                ))
              )}
            </GlassCard>

            <GlassCard className="space-y-3 p-5">
              <h2 className="font-display text-sm font-bold text-ink-primary">
                Volunteer Participation Breakdown
              </h2>
              {analytics.volunteer_participation.length === 0 ? (
                <p className="text-xs text-ink-muted">No volunteer assignments yet.</p>
              ) : (
                analytics.volunteer_participation.map((v) => (
                  <div
                    key={v.name}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-deep-navy/70 p-3 text-xs"
                  >
                    <span className="font-medium text-ink-primary">{v.name}</span>
                    <span className="font-mono text-electric-blue">
                      {v.count} camp(s)
                    </span>
                  </div>
                ))
              )}
            </GlassCard>
          </div>
        </>
      )}
    </div>
  );
}
