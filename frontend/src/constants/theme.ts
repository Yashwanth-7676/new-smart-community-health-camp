export const APP_META = {
  brandName: process.env.NEXT_PUBLIC_APP_NAME || "PulseCamp Health",
  fullName: "Smart Community Health Camp Management System",
  apiBaseUrl: process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api",
} as const;

export const THEME_COLORS = {
  primaryBg: "#080D18",
  secondaryBg: "#0D1626",
  surface: "#111E30",
  elevatedSurface: "#17283C",
  electricBlue: "#2563EB",
  neonCyan: "#00D9FF",
  primaryText: "#F4F8FF",
  secondaryText: "#A6B5C9",
  mutedText: "#718198",
  success: "#10B981",
  warning: "#F59E0B",
  error: "#EF4444",
  info: "#38BDF8",
  medicalCritical: "#F43F5E",
} as const;
