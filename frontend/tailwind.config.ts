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

        // Text Tokens (WCAG AA compliant on Midnight/Obsidian/Surface)
        "ink-primary": "#F4F8FF",
        "ink-secondary": "#A6B5C9",
        "ink-muted": "#8B9BB4",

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
      backgroundImage: {
        "hero-radial":
          "radial-gradient(circle at 50% 35%, rgba(0, 217, 255, 0.16), rgba(37, 99, 235, 0.08) 45%, transparent 72%)",
        "glass-sheen":
          "linear-gradient(135deg, rgba(244, 248, 255, 0.09) 0%, rgba(244, 248, 255, 0.02) 45%, rgba(0, 217, 255, 0.04) 100%)",
      },
      boxShadow: {
        "cyan-glow": "0 0 26px -4px rgba(0, 217, 255, 0.22)",
        "cyan-glow-lg": "0 0 42px -4px rgba(0, 217, 255, 0.36)",
        "blue-glow": "0 0 32px -4px rgba(37, 99, 235, 0.34)",
        "glow-button":
          "0 10px 30px -6px rgba(37, 99, 235, 0.55), 0 0 22px -4px rgba(0, 217, 255, 0.35)",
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
