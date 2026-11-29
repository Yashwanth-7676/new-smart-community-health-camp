"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  HeartHandshake,
  ShieldAlert,
  Stethoscope,
  UserPlus,
} from "lucide-react";
import { Scene3DShell } from "@/components/3d/Scene3DShell";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { useToast } from "@/components/feedback/Toast";
import { PageContainer } from "@/components/layout/PageContainer";
import { Tabs, type TabOption } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import { Checkbox } from "@/components/ui/SelectionControls";
import { extractApiErrorMessage } from "@/services/api-client";
import { registerRequest } from "@/services/auth.service";
import type { PublicRegisterRole } from "@/types/auth";

const ROLE_TABS: TabOption[] = [
  { id: "PATIENT", label: "Patient", icon: <UserPlus className="h-3.5 w-3.5" /> },
  { id: "DOCTOR", label: "Doctor", icon: <Stethoscope className="h-3.5 w-3.5" /> },
  { id: "ORGANIZER", label: "Organizer", icon: <Building2 className="h-3.5 w-3.5" /> },
  {
    id: "VOLUNTEER",
    label: "Volunteer",
    icon: <HeartHandshake className="h-3.5 w-3.5" />,
  },
];

export default function RegisterPage() {
  const router = useRouter();
  const { pushToast } = useToast();

  const [role, setRole] = useState<PublicRegisterRole>("PATIENT");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [privacyConsent, setPrivacyConsent] = useState(false);

  // Patient
  const [city, setCity] = useState("");
  const [gender, setGender] = useState("");
  const [bloodGroup, setBloodGroup] = useState("");

  // Doctor
  const [licenseNumber, setLicenseNumber] = useState("");
  const [qualifications, setQualifications] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [documentReference, setDocumentReference] = useState("");

  // Organizer
  const [organizationName, setOrganizationName] = useState("");
  const [organizationType, setOrganizationType] = useState("");
  const [registrationReference, setRegistrationReference] = useState("");

  // Volunteer
  const [experienceSummary, setExperienceSummary] = useState("");
  const [availability, setAvailability] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (password !== confirmPassword) {
      setErrorMsg("Password and confirm password do not match.");
      return;
    }
    if (!privacyConsent) {
      setErrorMsg("You must consent to the privacy terms to register.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerRequest({
        role,
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        confirm_password: confirmPassword,
        privacy_consent: privacyConsent,
        city: city || undefined,
        gender: gender || undefined,
        blood_group: bloodGroup || undefined,
        license_number: licenseNumber || undefined,
        qualifications: qualifications || undefined,
        specialization: specialization || undefined,
        document_reference: documentReference || undefined,
        organization_name: organizationName || undefined,
        organization_type: organizationType || undefined,
        registration_reference: registrationReference || undefined,
        experience_summary: experienceSummary || undefined,
        availability: availability || undefined,
      });

      pushToast({
        title: "Account Created",
        description: res.message,
        tone: "success",
      });
      if (res.user.is_email_verified) {
        router.push("/auth/login");
      } else {
        router.push(`/auth/verify-email?email=${encodeURIComponent(res.user.email)}`);
      }
    } catch (err) {
      setErrorMsg(extractApiErrorMessage(err, "Registration failed. Check inputs."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="relative min-h-[calc(100vh-5rem)] overflow-hidden py-10 sm:py-14">
      <div className="pointer-events-none fixed inset-0 -z-10 opacity-75">
        <Scene3DShell scene="auth" decorative className="h-full w-full" />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(139,92,246,0.16),transparent_52%),radial-gradient(ellipse_at_bottom_right,rgba(255,176,32,0.14),transparent_52%)]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-midnight/65 via-midnight/75 to-midnight/90 backdrop-blur-[2px]"
        />
      </div>
      <PageContainer className="relative z-10 max-w-3xl space-y-6">
        <GlassCard variant="floating" className="glass-border-aurora p-7 sm:p-10">
          <div className="space-y-3">
            <Badge label="SECURE ONBOARDING" tone="violet" dot />
            <h1 className="text-page-title bg-gradient-to-r from-[#F4F8FF] via-accent-mint to-accent-violet bg-clip-text text-transparent">
              Join PulseCamp Health
            </h1>
            <p className="text-sm text-ink-secondary">
              Select your role to complete onboarding. Doctors and Organizers undergo
              administrator credential verification before accessing clinical or camp
              management privileges.
            </p>
          </div>

          <div className="mt-6">
            <Tabs
              tabs={ROLE_TABS}
              activeId={role}
              onChange={(id) => {
                setRole(id as PublicRegisterRole);
                setErrorMsg(null);
              }}
              ariaLabel="Select registration role"
              layoutGroupId="register-role-tabs"
            />
          </div>

          <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/10 bg-obsidian/70 px-3.5 py-2.5 text-xs text-ink-muted">
            <ShieldAlert className="h-4 w-4 shrink-0 text-neon-cyan" />
            <span>
              Administrator accounts are provisioned strictly through authorized internal
              governance and cannot be self-registered.
            </span>
          </div>

          {errorMsg ? (
            <Alert
              variant="error"
              title="Registration Error"
              description={errorMsg}
              className="mt-5"
            />
          ) : null}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Full Name"
                required
                placeholder="Dr. / Alex Rivera"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
              <Input
                label="Email Address"
                type="email"
                required
                placeholder="alex@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                label="Phone Number"
                type="tel"
                required
                placeholder="+1 555 010 1234"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                hint="Stored encrypted with AES-256-GCM."
              />

              {role === "PATIENT" ? (
                <Input
                  label="City / District (Optional)"
                  placeholder="North District"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              ) : null}
            </div>

            {role === "PATIENT" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Select
                  label="Gender (Optional)"
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  placeholder="Prefer not to say"
                  options={[
                    { value: "Female", label: "Female" },
                    { value: "Male", label: "Male" },
                    { value: "Non-binary", label: "Non-binary" },
                  ]}
                />
                <Select
                  label="Blood Group (Optional)"
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  placeholder="Unknown / Select"
                  options={[
                    { value: "A+", label: "A+" },
                    { value: "A-", label: "A-" },
                    { value: "B+", label: "B+" },
                    { value: "B-", label: "B-" },
                    { value: "O+", label: "O+" },
                    { value: "O-", label: "O-" },
                    { value: "AB+", label: "AB+" },
                    { value: "AB-", label: "AB-" },
                  ]}
                />
              </div>
            ) : null}

            {role === "DOCTOR" ? (
              <div className="grid gap-4 rounded-2xl border border-neon-cyan/20 bg-obsidian/65 p-4 sm:grid-cols-2">
                <Input
                  label="Medical License / Registration Number"
                  required
                  placeholder="MED-REG-2026-001"
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value)}
                />
                <Input
                  label="Specialization"
                  required
                  placeholder="General Medicine / Cardiology"
                  value={specialization}
                  onChange={(e) => setSpecialization(e.target.value)}
                />
                <Input
                  label="Qualifications"
                  required
                  placeholder="MBBS, MD"
                  value={qualifications}
                  onChange={(e) => setQualifications(e.target.value)}
                />
                <Input
                  label="Credential Document Reference"
                  placeholder="Board registry ID or verification ref"
                  value={documentReference}
                  onChange={(e) => setDocumentReference(e.target.value)}
                />
              </div>
            ) : null}

            {role === "ORGANIZER" ? (
              <div className="grid gap-4 rounded-2xl border border-electric-blue/25 bg-obsidian/65 p-4 sm:grid-cols-2">
                <Input
                  label="Organization Name"
                  required
                  placeholder="Community Health Initiative"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                />
                <Input
                  label="Organization Type"
                  placeholder="NGO / Municipal Clinic / Foundation"
                  value={organizationType}
                  onChange={(e) => setOrganizationType(e.target.value)}
                />
                <Input
                  label="Registration / Charter Reference"
                  placeholder="ORG-REG-9012"
                  value={registrationReference}
                  onChange={(e) => setRegistrationReference(e.target.value)}
                  className="sm:col-span-2"
                />
              </div>
            ) : null}

            {role === "VOLUNTEER" ? (
              <div className="grid gap-4 rounded-2xl border border-clinical-emerald/25 bg-obsidian/65 p-4">
                <Input
                  label="Availability"
                  required
                  placeholder="Weekends, 08:00–16:00"
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value)}
                />
                <Textarea
                  label="Relevant Experience"
                  required
                  placeholder="First-aid certification, registration desk support, multilingual coordination..."
                  value={experienceSummary}
                  onChange={(e) => setExperienceSummary(e.target.value)}
                />
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="relative">
                <Input
                  label="Password"
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder="Min 8 chars, upper, lower, digit, symbol"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  hint="Include uppercase, lowercase, number, and symbol."
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-[31px] rounded-lg p-1 text-ink-muted hover:text-neon-cyan"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <Input
                label="Confirm Password"
                type={showPassword ? "text" : "password"}
                required
                placeholder="Re-enter password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                error={
                  confirmPassword && password !== confirmPassword
                    ? "Passwords do not match."
                    : undefined
                }
              />
            </div>

            <Checkbox
              label="I consent to the PulseCamp Privacy Policy and Terms of Service"
              description="Required to create a protected healthcare account."
              checked={privacyConsent}
              onChange={(e) => setPrivacyConsent(e.target.checked)}
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              rightIcon={<ArrowRight className="h-4 w-4" />}
              className="w-full"
            >
              {submitting ? "Creating Account..." : `Register as ${role}`}
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-secondary">
            Already registered?{" "}
            <Link
              href="/auth/login"
              className="font-semibold text-neon-cyan hover:underline"
            >
              Sign in here
            </Link>
          </p>
        </GlassCard>
      </PageContainer>
    </main>
  );
}
