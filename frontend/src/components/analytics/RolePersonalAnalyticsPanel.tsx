"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, ShieldCheck } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/data-display/Badge";
import { ChartContainer } from "@/components/data-display/ChartContainer";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { StatCard } from "@/components/ui/Cards";
import { Select } from "@/components/ui/FormControls";
import { fetchPersonalAnalytics } from "@/services/analytics.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type { AnalyticsDatePreset, RolePersonalAnalytics } from "@/types/analytics";

export function RolePersonalAnalyticsPanel({ title }: { title?: string }) {
  const [preset, setPreset] = useState<AnalyticsDatePreset>("LAST_30_DAYS");
  const [data, setData] = useState<RolePersonalAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetchPersonalAnalytics(preset);
      setData(res);
    } catch (e) {
      setErr(extractApiErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [preset]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-page-title">{title ?? "Personal Activity Analytics"}</h1>
            {data && <Badge tone="cyan" label={`${data.role} Scope`} />}
          </div>
          <p className="text-sm text-ink-secondary">
            Strictly self-scoped operational activity summary powered by real database
            records.
          </p>
        </div>

        <div className="w-48">
          <Select
            label="Time Window"
            value={preset}
            onChange={(e) => setPreset(e.target.value as AnalyticsDatePreset)}
            options={[
              { value: "TODAY", label: "Today" },
              { value: "LAST_7_DAYS", label: "Last 7 Days" },
              { value: "LAST_30_DAYS", label: "Last 30 Days" },
              { value: "LAST_90_DAYS", label: "Last 90 Days" },
              { value: "LAST_12_MONTHS", label: "Last 12 Months" },
            ]}
          />
        </div>
      </div>

      {data && (
        <Alert
          variant="info"
          title="Privacy & Role Isolation"
          description={data.privacy_scope_note}
        />
      )}

      {err && <Alert variant="error" title="Analytics Error" description={err} />}

      {loading || !data ? (
        <div className="flex justify-center py-12">
          <Spinner size="lg" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.kpis.map((k) => (
              <StatCard
                key={k.label}
                label={k.label}
                value={String(k.count)}
                supportingText={`${preset.replaceAll("_", " ")}`}
              />
            ))}
          </div>

          <ChartContainer
            title="Activity Timeline"
            subtitle={`Verified events between ${new Date(data.filters.start_utc).toLocaleDateString()} and ${new Date(data.filters.end_utc).toLocaleDateString()}`}
            legend={
              <span className="flex items-center gap-1.5 text-xs text-ink-secondary">
                <ShieldCheck className="h-3.5 w-3.5 text-neon-cyan" />
                Verified Records Only
              </span>
            }
          >
            {data.activity_trends.length === 0 ? (
              <EmptyState
                icon={<Activity className="h-5 w-5" />}
                title="No Activity in Window"
                description="Your own verified appointments, shifts, or registrations will plot here."
                className="h-full"
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.activity_trends}>
                  <CartesianGrid stroke="rgba(166,181,201,0.08)" strokeDasharray="3 3" />
                  <XAxis dataKey="date" stroke="#718198" fontSize={11} />
                  <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(13, 22, 38, 0.95)",
                      borderColor: "rgba(0, 217, 255, 0.35)",
                      borderRadius: "10px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="#00D9FF"
                    fill="rgba(0, 217, 255, 0.2)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </ChartContainer>
        </>
      )}
    </div>
  );
}
