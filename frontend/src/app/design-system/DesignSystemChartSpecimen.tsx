"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartContainer } from "@/components/data-display/ChartContainer";

const THROUGHPUT_SPECIMEN = [
  { hour: "09:00", checkins: 18, consultations: 12 },
  { hour: "10:00", checkins: 34, consultations: 27 },
  { hour: "11:00", checkins: 48, consultations: 41 },
  { hour: "12:00", checkins: 39, consultations: 36 },
  { hour: "13:00", checkins: 28, consultations: 31 },
  { hour: "14:00", checkins: 44, consultations: 40 },
];

export function DesignSystemChartSpecimen() {
  return (
    <ChartContainer
      title="UI Specimen · Camp Station Throughput"
      subtitle="Sample Recharts container styling with midnight gradient & cyan telemetry"
      legend={
        <div className="flex items-center gap-4 text-xs">
          <span className="flex items-center gap-1.5 text-ink-secondary">
            <span className="h-2.5 w-2.5 rounded-full bg-neon-cyan" />
            Check-ins
          </span>
          <span className="flex items-center gap-1.5 text-ink-secondary">
            <span className="h-2.5 w-2.5 rounded-full bg-electric-blue" />
            Consultations
          </span>
        </div>
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={THROUGHPUT_SPECIMEN}
          margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
        >
          <defs>
            <linearGradient id="cyanFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#00D9FF" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#00D9FF" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="blueFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#2563EB" stopOpacity={0.35} />
              <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(166,181,201,0.08)" strokeDasharray="3 3" />
          <XAxis
            dataKey="hour"
            stroke="#718198"
            fontSize={12}
            tickLine={false}
            axisLine={false}
          />
          <YAxis stroke="#718198" fontSize={12} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{
              backgroundColor: "rgba(13, 22, 38, 0.94)",
              borderColor: "rgba(0, 217, 255, 0.3)",
              borderRadius: "12px",
              color: "#F4F8FF",
              fontSize: "12px",
            }}
          />
          <Area
            type="monotone"
            dataKey="checkins"
            stroke="#00D9FF"
            strokeWidth={2}
            fill="url(#cyanFill)"
          />
          <Area
            type="monotone"
            dataKey="consultations"
            stroke="#2563EB"
            strokeWidth={2}
            fill="url(#blueFill)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </ChartContainer>
  );
}
