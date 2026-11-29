"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartContainer } from "@/components/data-display/ChartContainer";
import type { DoctorOverview } from "@/types/doctor";

interface DoctorWorkloadChartProps {
  data: DoctorOverview["weekly_activity"];
}

/**
 * Lazy-loaded Recharts 7-day clinical throughput bar chart so `/dashboard/doctor`
 * keeps its initial First Load JS aligned with sibling Command Center dashboards.
 */
export default function DoctorWorkloadChart({ data }: DoctorWorkloadChartProps) {
  return (
    <ChartContainer
      title="7-Day Clinical Workload"
      subtitle="Verified daily appointments & consultation throughput"
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data}>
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
          <Bar
            dataKey="appointments"
            name="Appointments"
            fill="#2563EB"
            radius={[6, 6, 0, 0]}
          />
          <Bar
            dataKey="consultations"
            name="Consultations"
            fill="#00D9FF"
            radius={[6, 6, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}
