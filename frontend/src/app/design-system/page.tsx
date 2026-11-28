"use client";

import { useState } from "react";
import {
  Activity,
  Bell,
  Calendar,
  HeartPulse,
  LayoutGrid,
  Plus,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Stethoscope,
  Trash2,
  Users,
} from "lucide-react";
import { DesignSystemChartSpecimen } from "@/app/design-system/DesignSystemChartSpecimen";
import { Badge, type MedicalStatus } from "@/components/data-display/Badge";
import { DataTable, type TableColumn } from "@/components/data-display/DataTable";
import {
  CircularProgress,
  ProgressBar,
} from "@/components/data-display/ProgressIndicators";
import { Alert } from "@/components/feedback/Alert";
import { ConfirmDialog, Dialog, Drawer } from "@/components/feedback/Dialog";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState, Skeleton } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { PageContainer } from "@/components/layout/PageContainer";
import { Sidebar, type SidebarItem } from "@/components/layout/Sidebar";
import { Tabs, type TabOption } from "@/components/layout/Tabs";
import { Button, IconButton } from "@/components/ui/Button";
import { InfoCard, StatCard } from "@/components/ui/Cards";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { Checkbox, RadioGroup } from "@/components/ui/SelectionControls";

const COLOR_SWATCHES = [
  { name: "Primary BG", hex: "#080D18", role: "Canvas base" },
  { name: "Secondary BG", hex: "#0D1626", role: "Depth gradient" },
  { name: "Surface", hex: "#111E30", role: "Card surface" },
  { name: "Elevated", hex: "#17283C", role: "Floating / hover" },
  { name: "Electric Blue", hex: "#2563EB", role: "Primary action" },
  { name: "Neon Cyan", hex: "#00D9FF", role: "Telemetry focus" },
  { name: "Success", hex: "#10B981", role: "Nominal / Verified" },
  { name: "Warning", hex: "#F59E0B", role: "Urgent triage" },
  { name: "Error", hex: "#EF4444", role: "Validation / Error" },
  { name: "Critical", hex: "#F43F5E", role: "High-acuity alert" },
];

const SIDEBAR_ITEMS: SidebarItem[] = [
  { id: "tokens", label: "Tokens & Type", icon: <LayoutGrid className="h-4 w-4" /> },
  {
    id: "controls",
    label: "Buttons & Forms",
    icon: <SlidersHorizontal className="h-4 w-4" />,
    badge: "12",
  },
  { id: "navigation", label: "Nav & Overlays", icon: <Bell className="h-4 w-4" /> },
  { id: "clinical", label: "Data & Clinical", icon: <Stethoscope className="h-4 w-4" /> },
];

const TABS: TabOption[] = [
  { id: "all", label: "All Components", icon: <LayoutGrid className="h-3.5 w-3.5" /> },
  { id: "forms", label: "Forms & Inputs" },
  { id: "overlays", label: "Overlays & Feedback" },
];

interface QueueSpecimenRow {
  token: string;
  station: string;
  specialty: string;
  vitals: string;
  status: MedicalStatus;
}

const TABLE_ROWS: QueueSpecimenRow[] = [
  {
    token: "SPEC-A01",
    station: "Station 01",
    specialty: "General Medicine",
    vitals: "BP 118/76 · SpO2 99%",
    status: "ROUTINE",
  },
  {
    token: "SPEC-A02",
    station: "Station 02",
    specialty: "Cardiology Screening",
    vitals: "BP 142/90 · HR 96 bpm",
    status: "URGENT",
  },
  {
    token: "SPEC-A03",
    station: "Station 03",
    specialty: "Pediatrics",
    vitals: "Temp 37.1°C · HR 88 bpm",
    status: "IN_CONSULTATION",
  },
  {
    token: "SPEC-A04",
    station: "Pharmacy",
    specialty: "General Medicine",
    vitals: "E-Rx Issued",
    status: "COMPLETED",
  },
];

const TABLE_COLUMNS: TableColumn<QueueSpecimenRow>[] = [
  {
    key: "token",
    header: "Specimen ID",
    render: (r) => <span className="text-clinical-value text-neon-cyan">{r.token}</span>,
  },
  { key: "station", header: "Station", render: (r) => r.station },
  { key: "specialty", header: "Specialty", render: (r) => r.specialty },
  {
    key: "vitals",
    header: "Vitals Specimen",
    render: (r) => (
      <span className="text-clinical-value text-xs text-ink-secondary">{r.vitals}</span>
    ),
  },
  {
    key: "status",
    header: "Status",
    align: "right",
    render: (r) => <Badge status={r.status} dot />,
  },
];

export default function DesignSystemPage() {
  const { pushToast } = useToast();
  const [activeSidebar, setActiveSidebar] = useState("tokens");
  const [activeTab, setActiveTab] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [consentChecked, setConsentChecked] = useState(true);
  const [triageMode, setTriageMode] = useState("routine");
  const [campTitle, setCampTitle] = useState("Community Cardiac & Wellness Camp");
  const [specialty, setSpecialty] = useState("general");

  return (
    <main className="py-10 sm:py-14">
      <PageContainer className="space-y-10">
        {/* Header & Breadcrumbs */}
        <section className="space-y-4">
          <Breadcrumbs
            items={[{ label: "Home", href: "/" }, { label: "Design System" }]}
          />

          <GlassCard variant="floating" className="p-7 sm:p-9">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <Badge label="STEP 03 · VISUAL IDENTITY & UI KIT" tone="cyan" dot />
                <h1 className="text-page-title mt-4">
                  PulseCamp Design System &amp; Component Showcase
                </h1>
                <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary sm:text-base">
                  Midnight-black surfaces, electric-blue primary controls, restrained
                  neon-cyan telemetry accents, accessible typography, and layered
                  glassmorphism engineered for healthcare operations.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  leftIcon={<Bell className="h-4 w-4" />}
                  onClick={() =>
                    pushToast({
                      title: "Telemetry Synced",
                      description: "Design system toast notification triggered.",
                      tone: "info",
                    })
                  }
                >
                  Trigger Toast
                </Button>
                <Button variant="outline" onClick={() => setDialogOpen(true)}>
                  Open Dialog
                </Button>
              </div>
            </div>
          </GlassCard>
        </section>

        {/* 1. Colors & Surfaces */}
        <section className="space-y-4">
          <h2 className="text-section-title">
            1. Color Tokens &amp; Glass Surface Variants
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {COLOR_SWATCHES.map((swatch) => (
              <GlassCard key={swatch.name} className="p-3.5">
                <div
                  className="h-12 w-full rounded-xl border border-white/15"
                  style={{ backgroundColor: swatch.hex }}
                />
                <p className="mt-2.5 text-xs font-semibold text-ink-primary">
                  {swatch.name}
                </p>
                <p className="font-mono text-[11px] text-neon-cyan">{swatch.hex}</p>
                <p className="text-[11px] text-ink-muted">{swatch.role}</p>
              </GlassCard>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <GlassCard variant="default" className="p-5">
              <Badge label="glass-card" tone="neutral" />
              <p className="mt-3 text-sm font-semibold text-ink-primary">
                Standard Dashboard Card
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                Controlled opacity with 18px blur and subtle top specular edge.
              </p>
            </GlassCard>
            <GlassCard variant="floating" className="p-5">
              <Badge label="glass-floating" tone="cyan" />
              <p className="mt-3 text-sm font-semibold text-ink-primary">
                Floating HUD Panel
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                Elevated surface with cyan hairline border and soft ambient glow.
              </p>
            </GlassCard>
            <GlassCard variant="interactive" className="p-5">
              <Badge label="glass-interactive" tone="blue" />
              <p className="mt-3 text-sm font-semibold text-ink-primary">
                Interactive Hover Card
              </p>
              <p className="mt-1 text-xs text-ink-secondary">
                Hover or focus for subtle elevation lift and cyan reflection.
              </p>
            </GlassCard>
          </div>
        </section>

        {/* 2. Typography & KPI Cards */}
        <section className="space-y-4">
          <h2 className="text-section-title">
            2. Typography Scale &amp; Statistic Cards
          </h2>
          <div className="grid gap-4 lg:grid-cols-3">
            <GlassCard className="space-y-4 lg:col-span-2">
              <p className="font-mono text-[11px] uppercase tracking-widest text-neon-cyan">
                Display · Page · Section · Body · Clinical Mono
              </p>
              <p className="text-display">Display Heading 34–52px</p>
              <p className="text-page-title">Page Heading 26–36px</p>
              <p className="text-section-title">Section Heading 18–22px</p>
              <p className="text-base leading-relaxed text-ink-primary">
                Body &amp; Medical Information: High-contrast text (#F4F8FF) with relaxed
                1.65 line-height ensures effortless clinical scanning in low-light or
                bright camp environments.
              </p>
              <p className="text-sm text-ink-secondary">
                Supporting text (#A6B5C9) and{" "}
                <span className="text-ink-muted">muted metadata (#718198)</span>.
              </p>
              <div className="rounded-xl border border-white/10 bg-obsidian/80 p-3.5">
                <span className="text-xs text-ink-muted">
                  UI Specimen Vitals Readout:{" "}
                </span>
                <span className="text-clinical-value text-sm font-semibold text-neon-cyan">
                  BP 120/78 mmHg · HR 72 bpm · SpO2 99% · Temp 36.7°C
                </span>
              </div>
            </GlassCard>

            <div className="flex flex-col gap-4">
              <StatCard
                label="Specimen Metric · Throughput"
                value="94.2%"
                delta="+6.4%"
                deltaTone="emerald"
                icon={<HeartPulse className="h-4 w-4" />}
                supportingText="UI specimen metric — not live patient data"
              />
              <InfoCard
                title="Clinical Readability Rule"
                description="Tabular numerals and high-contrast borders prevent visual fatigue during multi-hour camp triage."
                icon={<ShieldCheck className="h-4 w-4" />}
                badge="WCAG AA+"
                badgeTone="cyan"
              />
            </div>
          </div>
        </section>

        {/* 3. Buttons & Forms */}
        <section className="space-y-4">
          <h2 className="text-section-title">
            3. Buttons, Interactive States &amp; Form Controls
          </h2>
          <div className="grid gap-6 lg:grid-cols-2">
            <GlassCard className="space-y-5">
              <div>
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                  Button Variants &amp; Sizes
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />}>
                    Primary
                  </Button>
                  <Button variant="secondary">Secondary</Button>
                  <Button variant="outline">Outline</Button>
                  <Button variant="ghost">Ghost</Button>
                  <Button variant="danger" leftIcon={<Trash2 className="h-4 w-4" />}>
                    Danger
                  </Button>
                  <IconButton
                    aria-label="Workspace settings"
                    icon={<Settings className="h-4 w-4" />}
                  />
                </div>
              </div>

              <div>
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                  Loading, Disabled &amp; Size Variants
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <Button size="sm" variant="primary">
                    Small
                  </Button>
                  <Button size="md" variant="primary" loading>
                    Saving
                  </Button>
                  <Button size="lg" variant="outline" disabled>
                    Disabled
                  </Button>
                </div>
              </div>

              <div className="border-t border-white/10 pt-4">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                  Checkboxes &amp; Radio Selection
                </p>
                <div className="space-y-3">
                  <Checkbox
                    label="Enable pre-camp email reminder"
                    description="Sends automated schedule confirmation 24 hours prior."
                    checked={consentChecked}
                    onChange={(e) => setConsentChecked(e.target.checked)}
                  />
                  <RadioGroup
                    name="triage-mode"
                    legend="Specimen Triage Priority Mode"
                    value={triageMode}
                    onChange={setTriageMode}
                    options={[
                      {
                        value: "routine",
                        label: "Standard Queue",
                        description: "First-come scheduled appointment order.",
                      },
                      {
                        value: "urgent",
                        label: "Priority Triage",
                        description: "Escalated screening lane for urgent vitals.",
                      },
                    ]}
                  />
                </div>
              </div>
            </GlassCard>

            <GlassCard className="space-y-4">
              <Input
                label="Camp Title"
                required
                value={campTitle}
                onChange={(e) => setCampTitle(e.target.value)}
                hint="Displayed publicly on the camp discovery board."
              />
              <Select
                label="Primary Specialty"
                value={specialty}
                onChange={(e) => setSpecialty(e.target.value)}
                options={[
                  { value: "general", label: "General Medicine" },
                  { value: "cardiology", label: "Cardiology Screening" },
                  { value: "pediatrics", label: "Pediatrics" },
                ]}
                success="Specialty roster validated."
              />
              <Input
                label="Capacity Limit (Validation Demo)"
                defaultValue="0"
                error="Capacity must be greater than zero."
              />
              <Textarea
                label="Venue Accessibility Notes"
                placeholder="Wheelchair ramp, shaded waiting bay, ground-floor triage..."
              />
            </GlassCard>
          </div>
        </section>

        {/* 4. Navigation, Feedback & Overlays */}
        <section className="space-y-4">
          <h2 className="text-section-title">
            4. Navigation, Overlays &amp; Feedback States
          </h2>
          <div className="grid gap-6 lg:grid-cols-3">
            <Sidebar
              title="Role Sidebar Preview"
              items={SIDEBAR_ITEMS}
              activeId={activeSidebar}
              onSelect={setActiveSidebar}
            />

            <GlassCard className="space-y-5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Tabs
                  tabs={TABS}
                  activeId={activeTab}
                  onChange={setActiveTab}
                  layoutGroupId="showcase-tabs"
                />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setDrawerOpen(true)}>
                    Open Drawer
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setConfirmOpen(true)}>
                    Confirm Modal
                  </Button>
                </div>
              </div>

              <div className="space-y-3">
                <Alert
                  variant="medical"
                  title="Clinical Guardrail Notice"
                  description="AI-assisted summaries remain advisory drafts until explicitly signed off by an attending physician."
                />
                <Alert
                  variant="success"
                  title="Verification Complete"
                  description="All accessibility contrast and keyboard focus tokens verified."
                />
                <Alert
                  variant="warning"
                  title="Capacity Threshold Approaching"
                  description="Sample camp slot allocation is above 85% utilization."
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2.5 rounded-xl border border-white/10 bg-obsidian/60 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink-secondary">
                      Loading &amp; Skeletons
                    </span>
                    <Spinner size="sm" />
                  </div>
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>

                <EmptyState
                  icon={<Calendar className="h-5 w-5" />}
                  title="No Pending Requests"
                  description="Empty state pattern with clear next action."
                  action={
                    <Button size="sm" variant="secondary">
                      Create Schedule
                    </Button>
                  }
                  className="py-5"
                />
              </div>
            </GlassCard>
          </div>
        </section>

        {/* 5. Data Display & Charts */}
        <section className="space-y-4">
          <h2 className="text-section-title">
            5. Data Tables, Progress &amp; Chart Containers
          </h2>

          <GlassCard className="grid gap-6 md:grid-cols-3">
            <div className="space-y-4 md:col-span-2">
              <ProgressBar
                label="Registration Check-In Progress"
                value={76}
                tone="cyan"
              />
              <ProgressBar label="Doctor Station Readiness" value={92} tone="emerald" />
              <div className="flex flex-wrap gap-2 pt-1">
                <Badge status="ROUTINE" dot />
                <Badge status="URGENT" dot />
                <Badge status="CRITICAL" dot />
                <Badge status="IN_CONSULTATION" dot />
                <Badge status="COMPLETED" dot />
                <Badge status="SCHEDULED" dot />
              </div>
            </div>
            <div className="flex items-center justify-around rounded-xl border border-white/10 bg-obsidian/60 p-4">
              <CircularProgress value={84} label="Triage SLA" />
              <CircularProgress value={68} label="Slots Filled" />
            </div>
          </GlassCard>

          <DataTable
            columns={TABLE_COLUMNS}
            rows={TABLE_ROWS}
            rowKey={(r) => r.token}
            caption="UI specimen table showing medical status badges"
          />

          <DesignSystemChartSpecimen />
        </section>
      </PageContainer>

      {/* Overlay Demonstrations */}
      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Camp Shift Assignment"
        description="Glassmorphic dialog with Escape key & backdrop dismissal."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setDialogOpen(false);
                pushToast({
                  title: "Shift Preview Saved",
                  tone: "success",
                });
              }}
            >
              Save Changes
            </Button>
          </>
        }
      >
        <div className="flex items-center gap-3 rounded-xl border border-neon-cyan/20 bg-obsidian/70 p-4 text-sm text-ink-secondary">
          <Users className="h-5 w-5 shrink-0 text-neon-cyan" />
          <span>Modal surface uses 28px backdrop blur and #00D9FF border highlight.</span>
        </div>
      </Dialog>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() =>
          pushToast({
            title: "Confirmation Acknowledged",
            tone: "warning",
          })
        }
        title="Cancel Sample Camp Slot?"
        description="Confirmation modal pattern for destructive or clinical state changes."
        confirmLabel="Confirm Action"
        danger
      />

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Station Telemetry Drawer"
        description="Slide-over panel for quick clinical or logistics inspection."
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-white/10 bg-obsidian/75 p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-neon-cyan">
              <Activity className="h-4 w-4" />
              Drawer Surface Preview
            </div>
            <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
              Use drawers for detail inspection without losing underlying queue or
              dashboard scroll position.
            </p>
          </div>
          <ProgressBar label="Queue Flow Efficiency" value={88} tone="cyan" />
        </div>
      </Drawer>
    </main>
  );
}
