import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/features/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Core Surfaces (Step 03 Design Tokens)
        midnight: "#080D18",
        obsidian: "#0D1626",
        surface: "#111E30",
        "surface-elevated": "#17283C",

        // Brand Accents
        "electric-blue": "#2563EB",
        "neon-cyan": "#00D9FF",

        // Text Tokens
        "ink-primary": "#F4F8FF",
        "ink-secondary": "#A6B5C9",
        "ink-muted": "#718198",

        // Semantic & Medical Status Colors
        "clinical-emerald": "#10B981",
        "triage-amber": "#F59E0B",
        "critical-crimson": "#EF4444",
        "medical-critical": "#F43F5E",
        "clinical-info": "#38BDF8",
      },
      fontFamily: {
        display: ["Space Grotesk", "sans-serif"],
        sans: ["Inter", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      boxShadow: {
        "cyan-glow": "0 0 26px -4px rgba(0, 217, 255, 0.22)",
        "blue-glow": "0 0 32px -4px rgba(37, 99, 235, 0.34)",
        glass: "0 12px 36px -12px rgba(0, 0, 0, 0.65)",
      },
      transitionTimingFunction: {
        premium: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
