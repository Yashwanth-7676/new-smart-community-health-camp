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
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#DCE6E3" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "#46605B", fontSize: 11 }}
            axisLine={{ stroke: "#DCE6E3" }}
            tickLine={false}
            tickFormatter={(v: string) => v.slice(5)}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: "#46605B", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "#EEF6F4" }}
            contentStyle={{
              backgroundColor: "#FFFFFF",
              border: "1px solid #DCE6E3",
              borderRadius: "12px",
              color: "#0F2421",
              fontSize: "12px",
            }}
          />
          <Bar
            dataKey="appointments"
            name="Appointments"
            fill="#0B3B36"
            radius={[6, 6, 0, 0]}
          />
          <Bar
            dataKey="consultations"
            name="Consultations"
            fill="#0D9488"
            radius={[6, 6, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}
