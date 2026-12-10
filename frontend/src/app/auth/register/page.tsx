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
import { AuthShell } from "@/components/auth/AuthShell";
import { Alert } from "@/components/feedback/Alert";
import { useToast } from "@/components/feedback/Toast";
import { Tabs, type TabOption } from "@/components/layout/Tabs";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/FormControls";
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
    <AuthShell
      wide
      eyebrow="Community Onboarding"
      headline="Join PulseCamp Health."
      description="Create your account as a Patient, Doctor, Camp Organizer, or Volunteer. Doctor and Organizer credentials undergo administrator review."
    >
      <div className="space-y-6">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-brand-turquoise">
            Create Account
          </p>
          <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-forest-teal">
            Select your role to register
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Doctors and Organizers undergo administrator credential verification before
            accessing clinical or camp management privileges.
          </p>
        </div>

        <div>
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

        <div className="flex items-start gap-2.5 rounded-xl border border-clinical-border bg-mint-surface px-4 py-3 text-xs text-ink-secondary">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-clinical-teal" />
          <span>
            Administrator accounts are provisioned strictly through authorized internal
            governance and cannot be self-registered.
          </span>
        </div>

        {errorMsg ? (
          <Alert variant="error" title="Registration Error" description={errorMsg} />
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
          <section className="space-y-4">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Personal &amp; Contact Information
            </h3>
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
          </section>

          {role === "PATIENT" ? (
            <section className="space-y-4 rounded-xl border border-clinical-border bg-soft-bg p-4">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-clinical-teal">
                Patient Health Profile (Optional)
              </h3>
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
            </section>
          ) : null}

          {role === "DOCTOR" ? (
            <section className="space-y-4 rounded-xl border border-clinical-border bg-soft-bg p-4">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-clinical-teal">
                Medical Credentials
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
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
            </section>
          ) : null}

          {role === "ORGANIZER" ? (
            <section className="space-y-4 rounded-xl border border-clinical-border bg-soft-bg p-4">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-clinical-teal">
                Organization Verification
              </h3>
              <div className="grid gap-4 sm:grid-cols-2">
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
            </section>
          ) : null}

          {role === "VOLUNTEER" ? (
            <section className="space-y-4 rounded-xl border border-clinical-border bg-soft-bg p-4">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-clinical-teal">
                Volunteer Availability &amp; Experience
              </h3>
              <div className="grid gap-4">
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
            </section>
          ) : null}

          <section className="space-y-4">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-muted">
              Account Security
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="relative">
                <Input
                  label="Password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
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
                  className="absolute right-3 top-[31px] rounded-lg p-1 text-ink-muted hover:text-forest-teal"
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
                autoComplete="new-password"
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
          </section>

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

        <p className="border-t border-clinical-border pt-5 text-center text-sm text-ink-secondary">
          Already registered?{" "}
          <Link
            href="/auth/login"
            className="font-semibold text-brand-turquoise hover:text-forest-teal hover:underline"
          >
            Sign in here
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
