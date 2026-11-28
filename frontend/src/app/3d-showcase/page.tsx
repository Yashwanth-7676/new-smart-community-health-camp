"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import {
  Box,
  Camera,
  Globe2,
  PauseCircle,
  PlayCircle,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { Medical3DLoader } from "@/components/3d/core/Medical3DLoader";
import type { CameraPreset } from "@/components/3d/environment/CameraRig";
import type { ShowcaseSceneMode } from "@/components/3d/ShowcaseStage";
import type { MedicalObjectKind } from "@/components/3d/scenes/FloatingMedicalObjects";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { PageContainer } from "@/components/layout/PageContainer";
import { Tabs, type TabOption } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { InfoCard } from "@/components/ui/Cards";
import { GlassCard } from "@/components/ui/GlassCard";

const LazyShowcaseStage = dynamic(() => import("@/components/3d/ShowcaseStage"), {
  ssr: false,
  loading: () => <Medical3DLoader label="Loading 3D WebGL Engine..." />,
});

const SCENE_TABS: TabOption[] = [
  { id: "hero", label: "Hero Composition", icon: <Sparkles className="h-3.5 w-3.5" /> },
  { id: "anatomy", label: "Human Anatomy", icon: <UserCheck className="h-3.5 w-3.5" /> },
  { id: "globe", label: "Network Globe", icon: <Globe2 className="h-3.5 w-3.5" /> },
  { id: "objects", label: "Medical Objects", icon: <Box className="h-3.5 w-3.5" /> },
];

const CAMERA_PRESETS: CameraPreset[] = [
  { id: "front", label: "Front View", position: [0, 0.2, 5.4], target: [0, 0, 0] },
  { id: "orbital", label: "Orbital 3/4", position: [3.2, 1.3, 4.4], target: [0, 0, 0] },
  { id: "close", label: "Close Focus", position: [0, 0.45, 3.6], target: [0, 0.25, 0] },
  { id: "wide", label: "Wide Stage", position: [-2.6, 0.9, 6.2], target: [0, 0, 0] },
];

const OBJECT_FILTERS: { id: MedicalObjectKind; label: string }[] = [
  { id: "all", label: "All Objects" },
  { id: "cross", label: "Medical Cross" },
  { id: "shield", label: "Health Shield" },
  { id: "heart", label: "Heart Symbol" },
  { id: "capsule", label: "Medical Capsule" },
  { id: "rings", label: "Telemetry Rings" },
];

export default function ThreeDShowcasePage() {
  const [sceneMode, setSceneMode] = useState<ShowcaseSceneMode>("hero");
  const [objectFocus, setObjectFocus] = useState<MedicalObjectKind>("all");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>(CAMERA_PRESETS[0]);
  const [showParticles, setShowParticles] = useState(true);
  const [forceReducedMotion, setForceReducedMotion] = useState(false);

  return (
    <main className="py-10 sm:py-14">
      <PageContainer className="space-y-8">
        <section className="space-y-4">
          <Breadcrumbs
            items={[{ label: "Home", href: "/" }, { label: "3D Engine Showcase" }]}
          />

          <GlassCard className="p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <Badge label="STEP 04 · PROCEDURAL 3D ENGINE" tone="cyan" dot />
                <h1 className="text-page-title mt-3">
                  Interactive 3D Healthcare Visualization Engine
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary sm:text-base">
                  Lazy-loaded React Three Fiber scenes with adaptive device-tier DPR,
                  visibility-aware frame pausing, procedural lighting, and full GPU
                  resource disposal.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={forceReducedMotion ? "primary" : "outline"}
                  leftIcon={
                    forceReducedMotion ? (
                      <PlayCircle className="h-4 w-4" />
                    ) : (
                      <PauseCircle className="h-4 w-4" />
                    )
                  }
                  onClick={() => setForceReducedMotion((v) => !v)}
                >
                  {forceReducedMotion ? "Resume Motion" : "Pause Motion"}
                </Button>
                <Button
                  size="sm"
                  variant={showParticles ? "secondary" : "outline"}
                  onClick={() => setShowParticles((v) => !v)}
                >
                  {showParticles ? "Particles: On" : "Particles: Off"}
                </Button>
              </div>
            </div>
          </GlassCard>
        </section>

        <Alert
          variant="medical"
          title="Spatial Demonstration & Clinical Safety Notice"
          description="All 3D anatomical models and globe demonstration nodes are architectural visualizations only—not diagnostic tools or live patient statistics."
        />

        {/* Scene & Camera Controls */}
        <section className="space-y-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Tabs
              tabs={SCENE_TABS}
              activeId={sceneMode}
              onChange={(id) => setSceneMode(id as ShowcaseSceneMode)}
              layoutGroupId="3d-scene-tabs"
              ariaLabel="3D scene selector"
            />

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <Camera className="h-3.5 w-3.5 text-neon-cyan" />
                Camera:
              </span>
              {CAMERA_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  size="sm"
                  variant={cameraPreset.id === preset.id ? "primary" : "outline"}
                  onClick={() => setCameraPreset({ ...preset })}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>

          {sceneMode === "objects" ? (
            <div className="flex flex-wrap items-center gap-2">
              {OBJECT_FILTERS.map((item) => (
                <Button
                  key={item.id}
                  size="sm"
                  variant={objectFocus === item.id ? "secondary" : "ghost"}
                  onClick={() => setObjectFocus(item.id)}
                >
                  {item.label}
                </Button>
              ))}
            </div>
          ) : null}

          <LazyShowcaseStage
            mode={sceneMode}
            objectFocus={objectFocus}
            cameraPreset={cameraPreset}
            showParticles={showParticles}
            forceReducedMotion={forceReducedMotion}
          />
        </section>

        {/* Architecture Summary Cards */}
        <section className="grid gap-4 md:grid-cols-3">
          <InfoCard
            title="Adaptive Performance"
            description="Scales DPR and particle density across desktop, tablet, and mobile viewports while pausing off-screen canvases."
            badge="60 FPS Target"
            badgeTone="emerald"
          />
          <InfoCard
            title="Zero External Asset Bloat"
            description="100% original procedural Three.js geometries, GLSL particle shaders, and Lightformer studio reflections—no unverified third-party models."
            badge="MIT Original"
            badgeTone="cyan"
          />
          <InfoCard
            title="Live Camp Geo-Ready"
            description="HealthcareGlobe accepts typed latitude/longitude CampLocation nodes ready to bind to PostgreSQL camp data in future steps."
            badge="Lat/Lng Ready"
            badgeTone="blue"
          />
        </section>
      </PageContainer>
    </main>
  );
}
