"use client";

import { useState } from "react";
import { AboutMissionSection } from "@/components/landing/AboutMissionSection";
import { CampDiscoverySection } from "@/components/landing/CampDiscoverySection";
import { CommunityImpactSection } from "@/components/landing/CommunityImpactSection";
import { FinalCTASection } from "@/components/landing/FinalCTASection";
import { HealthcareServicesSection } from "@/components/landing/HealthcareServicesSection";
import { HeroSection } from "@/components/landing/HeroSection";
import { HowItWorksSection } from "@/components/landing/HowItWorksSection";
import { ImpactStatsSection } from "@/components/landing/ImpactStatsSection";

export default function HomePage() {
  const [selectedServiceFilter, setSelectedServiceFilter] = useState("");

  return (
    <main>
      <HeroSection />
      <ImpactStatsSection />
      <AboutMissionSection />
      <HealthcareServicesSection onSelectService={setSelectedServiceFilter} />
      <CampDiscoverySection initialQuery={selectedServiceFilter} />
      <HowItWorksSection />
      <CommunityImpactSection />
      <FinalCTASection />
    </main>
  );
}
