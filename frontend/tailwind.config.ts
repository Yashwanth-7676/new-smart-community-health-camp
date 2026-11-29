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
        // Core Dark Surfaces
        midnight: "#080D18",
        obsidian: "#0D1626",
        surface: "#111E30",
        "surface-elevated": "#17283C",

        // Brand & Multi-Accent Palette (Stage UI-1b)
        "electric-blue": "#2563EB",
        "neon-cyan": "#00D9FF",
        "accent-amber": "#FFB020",
        "accent-coral": "#FF6B5B",
        "accent-mint": "#2DD4A0",
        "accent-violet": "#8B5CF6",
        "accent-magenta": "#E879F9",

        // Per-Role Accent Tokens
        "role-admin": "#8B5CF6",
        "role-doctor": "#00D9FF",
        "role-patient": "#2DD4A0",
        "role-organizer": "#FFB020",
        "role-volunteer": "#FF6B5B",

        // Text Tokens (WCAG AA compliant on Midnight/Obsidian/Surface)
        "ink-primary": "#F4F8FF",
        "ink-secondary": "#A6B5C9",
        "ink-muted": "#8B9BB4",

        // Semantic & Medical Status Colors
        "clinical-emerald": "#2DD4A0",
        "triage-amber": "#FFB020",
        "critical-crimson": "#FF6B5B",
        "medical-critical": "#FF6B5B",
        "clinical-info": "#00D9FF",
      },
      fontFamily: {
        display: ["Space Grotesk", "sans-serif"],
        sans: ["Inter", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
      backgroundImage: {
        "hero-radial":
          "radial-gradient(circle at 18% 22%, rgba(232, 121, 249, 0.14), transparent 36%), radial-gradient(circle at 76% 26%, rgba(139, 92, 246, 0.19), transparent 44%), radial-gradient(circle at 52% 68%, rgba(0, 217, 255, 0.15), transparent 48%)",
        "hero-aurora":
          "linear-gradient(135deg, rgba(0, 217, 255, 0.15) 0%, rgba(139, 92, 246, 0.15) 50%, rgba(232, 121, 249, 0.12) 100%)",
        "glass-sheen":
          "linear-gradient(135deg, rgba(244, 248, 255, 0.09) 0%, rgba(139, 92, 246, 0.05) 48%, rgba(0, 217, 255, 0.06) 100%)",
        "gradient-border-aurora":
          "linear-gradient(135deg, rgba(0, 217, 255, 0.36), rgba(139, 92, 246, 0.3), rgba(232, 121, 249, 0.26))",
      },
      boxShadow: {
        "cyan-glow": "0 0 26px -4px rgba(0, 217, 255, 0.24)",
        "cyan-glow-lg": "0 0 42px -4px rgba(0, 217, 255, 0.38)",
        "blue-glow": "0 0 32px -4px rgba(37, 99, 235, 0.34)",
        "amber-glow": "0 0 28px -4px rgba(255, 176, 32, 0.28)",
        "coral-glow": "0 0 28px -4px rgba(255, 107, 91, 0.28)",
        "mint-glow": "0 0 28px -4px rgba(45, 212, 160, 0.28)",
        "violet-glow": "0 0 30px -4px rgba(139, 92, 246, 0.32)",
        "magenta-glow": "0 0 28px -4px rgba(232, 121, 249, 0.26)",
        "aurora-glow":
          "0 10px 34px -6px rgba(139, 92, 246, 0.26), 0 0 26px -4px rgba(0, 217, 255, 0.24)",
        "glow-button":
          "0 10px 30px -6px rgba(37, 99, 235, 0.5), 0 0 24px -4px rgba(139, 92, 246, 0.36)",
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
