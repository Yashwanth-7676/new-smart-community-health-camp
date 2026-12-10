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
        // Core Healthcare Brand Palette (Phase 1)
        "forest-teal": "#0B3B36",
        "clinical-teal": "#0F524C",
        "brand-mint": "#2DD4BF",
        "brand-turquoise": "#0B6B62",
        "soft-bg": "#F7FAF9",
        "mint-surface": "#EEF6F4",
        "clinical-border": "#DCE6E3",

        // Light-First Semantic Surfaces (preserving legacy keys for compatibility)
        midnight: "#F7FAF9",
        obsidian: "#EEF6F4",
        surface: "#FFFFFF",
        "surface-elevated": "#FFFFFF",

        // Accent Tokens mapped to Clinical Teal / Mint / Semantic
        "electric-blue": "#0B6B62",
        "neon-cyan": "#0B6B62",
        "accent-amber": "#D97706",
        "accent-coral": "#DC2626",
        "accent-mint": "#2DD4BF",
        "accent-violet": "#0F524C",
        "accent-magenta": "#14B8A6",

        // Per-Role Accent Tokens
        "role-admin": "#0B3B36",
        "role-doctor": "#0B6B62",
        "role-patient": "#059669",
        "role-organizer": "#D97706",
        "role-volunteer": "#0F766E",

        // Text Tokens (WCAG AA compliant on #FFFFFF / #F7FAF9)
        "ink-primary": "#0F2421",
        "ink-secondary": "#46605B",
        "ink-muted": "#526863",

        // Semantic & Medical Status Colors
        "clinical-emerald": "#059669",
        "triage-amber": "#D97706",
        "critical-crimson": "#DC2626",
        "medical-critical": "#DC2626",
        "clinical-info": "#0B6B62",
      },
      fontFamily: {
        display: ["Space Grotesk", "sans-serif"],
        sans: ["Inter", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      boxShadow: {
        "teal-sm": "0 1px 3px rgba(11, 59, 54, 0.06)",
        "teal-md": "0 10px 28px -10px rgba(11, 59, 54, 0.12)",
        "teal-lg": "0 20px 44px -14px rgba(11, 59, 54, 0.16)",
        "cyan-glow": "0 4px 14px -4px rgba(13, 148, 136, 0.18)",
        "cyan-glow-lg": "0 8px 24px -6px rgba(13, 148, 136, 0.24)",
        "blue-glow": "0 4px 14px -4px rgba(13, 148, 136, 0.22)",
        "amber-glow": "0 4px 14px -4px rgba(217, 119, 6, 0.18)",
        "coral-glow": "0 4px 14px -4px rgba(220, 38, 38, 0.18)",
        "mint-glow": "0 4px 14px -4px rgba(45, 212, 191, 0.22)",
        "violet-glow": "0 4px 14px -4px rgba(15, 82, 76, 0.2)",
        "magenta-glow": "0 4px 14px -4px rgba(20, 184, 166, 0.2)",
        "aurora-glow": "0 10px 28px -10px rgba(11, 59, 54, 0.14)",
        "glow-button": "0 6px 18px -4px rgba(11, 59, 54, 0.28)",
        glass: "0 4px 16px -6px rgba(11, 59, 54, 0.08)",
      },
      transitionTimingFunction: {
        premium: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
