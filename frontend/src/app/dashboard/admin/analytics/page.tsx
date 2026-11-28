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
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { Tabs, type TabOption } from "@/components/layout/Tabs";
import { fetchAdminAnalytics } from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type { AnalyticsResponse } from "@/types/auth";

const RANGE_TABS: TabOption[] = [
  { id: "7", label: "Last 7 Days" },
  { id: "30", label: "Last 30 Days" },
  { id: "90", label: "Last 90 Days" },
];

export default function AdminAnalyticsPage() {
  const [days, setDays] = useState("30");
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAnalytics = useCallback(async (rangeDays: number) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAdminAnalytics(rangeDays);
      setData(res);
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAnalytics(Number(days));
  }, [days, loadAnalytics]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-page-title">Reports &amp; Analytics</h1>
          <p className="text-sm text-ink-secondary">
            Real database-backed aggregations across registrations, camps, appointments,
            and staff participation.
          </p>
        </div>
        <Tabs
          tabs={RANGE_TABS}
          activeId={days}
          onChange={setDays}
          layoutGroupId="analytics-range-tabs"
        />
      </div>

      {errorMsg ? (
        <Alert variant="error" title="Analytics Load Error" description={errorMsg} />
      ) : null}

      {loading || !data ? (
        <div className="flex justify-center py-16">
          <Spinner size="lg" />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <ChartContainer
            title="Patient Registration Trend"
            subtitle={`New patient accounts over the past ${data.range_days} days`}
            legend={
              <span className="flex items-center gap-1.5 text-xs text-ink-secondary">
                <span className="h-2.5 w-2.5 rounded-full bg-neon-cyan" />
                Registrations
              </span>
            }
          >
            {data.registration_trends.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" />}
                title="No Registration Data in Range"
                description="Patient signups in this window will plot here."
                className="h-full"
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.registration_trends}>
                  <CartesianGrid stroke="rgba(166,181,201,0.08)" strokeDasharray="3 3" />
                  <XAxis dataKey="date" stroke="#718198" fontSize={11} />
                  <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(13, 22, 38, 0.95)",
                      borderColor: "rgba(0, 217, 255, 0.3)",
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

          <ChartContainer
            title="Appointment Activity Trend"
            subtitle={`Scheduled camp appointments over ${data.range_days} days`}
            legend={
              <span className="flex items-center gap-1.5 text-xs text-ink-secondary">
                <span className="h-2.5 w-2.5 rounded-full bg-electric-blue" />
                Appointments
              </span>
            }
          >
            {data.appointment_trends.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" />}
                title="No Appointment Data in Range"
                description="Scheduled appointments will appear here."
                className="h-full"
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.appointment_trends}>
                  <CartesianGrid stroke="rgba(166,181,201,0.08)" strokeDasharray="3 3" />
                  <XAxis dataKey="date" stroke="#718198" fontSize={11} />
                  <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(13, 22, 38, 0.95)",
                      borderColor: "rgba(37, 99, 235, 0.4)",
                      borderRadius: "10px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="#2563EB"
                    fill="rgba(37, 99, 235, 0.25)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </ChartContainer>

          <ChartContainer
            title="Health Camp Status Breakdown"
            subtitle="Distribution by lifecycle state"
          >
            {data.camp_status_breakdown.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" />}
                title="No Health Camps Recorded"
                description="Camp status counts appear once camps are created."
                className="h-full"
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.camp_status_breakdown}>
                  <CartesianGrid stroke="rgba(166,181,201,0.08)" strokeDasharray="3 3" />
                  <XAxis dataKey="name" stroke="#718198" fontSize={11} />
                  <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "rgba(13, 22, 38, 0.95)",
                      borderColor: "rgba(0, 217, 255, 0.3)",
                      borderRadius: "10px",
                    }}
                  />
                  <Bar dataKey="count" fill="#00D9FF" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartContainer>

          <ChartContainer
            title="Doctor & Volunteer Participation"
            subtitle="Verified vs camp-assigned workforce counts"
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={[...data.doctor_participation, ...data.volunteer_participation]}
              >
                <CartesianGrid stroke="rgba(166,181,201,0.08)" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#718198" fontSize={10} />
                <YAxis stroke="#718198" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "rgba(13, 22, 38, 0.95)",
                    borderColor: "rgba(37, 99, 235, 0.4)",
                    borderRadius: "10px",
                  }}
                />
                <Bar dataKey="count" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartContainer>
        </div>
      )}
    </div>
  );
}
