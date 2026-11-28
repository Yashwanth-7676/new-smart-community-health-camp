"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Save, ShieldPlus } from "lucide-react";
import { Spinner } from "@/components/feedback/Spinner";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  fetchPlatformSettings,
  provisionAdditionalAdmin,
  updatePlatformSettings,
} from "@/services/admin.service";
import { extractApiErrorMessage } from "@/services/api-client";
import type { PlatformSettingItem } from "@/types/auth";

export default function AdminSettingsPage() {
  const { pushToast } = useToast();
  const [settings, setSettings] = useState<PlatformSettingItem[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Admin provisioning
  const [adminName, setAdminName] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [provisioning, setProvisioning] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchPlatformSettings();
      setSettings(items);
      const map: Record<string, string> = {};
      items.forEach((i) => {
        map[i.key] = i.value;
      });
      setValues(map);
    } catch (err) {
      pushToast({
        title: "Failed to load settings",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await updatePlatformSettings(values);
      setSettings(updated);
      pushToast({ title: "Platform governance settings saved", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Save failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleProvisionAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setProvisioning(true);
    try {
      const created = await provisionAdditionalAdmin({
        full_name: adminName.trim(),
        email: adminEmail.trim(),
        password: adminPassword,
      });
      setAdminName("");
      setAdminEmail("");
      setAdminPassword("");
      pushToast({
        title: "Administrator provisioned",
        description: `Created ${created.email}`,
        tone: "success",
      });
    } catch (err) {
      pushToast({
        title: "Provisioning failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setProvisioning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-page-title">Platform Settings &amp; Governance</h1>
        <p className="text-sm text-ink-secondary">
          Configure operational defaults and provision authorized system administrators.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard className="space-y-4">
          <h2 className="text-section-title">Operational Configuration</h2>
          {loading ? (
            <div className="flex justify-center py-8">
              <Spinner size="md" />
            </div>
          ) : (
            <form onSubmit={(e) => void handleSaveSettings(e)} className="space-y-4">
              {settings.map((item) => {
                const isBoolean = item.value === "true" || item.value === "false";
                if (isBoolean) {
                  return (
                    <Select
                      key={item.key}
                      label={item.key}
                      hint={item.description}
                      value={values[item.key] ?? item.value}
                      onChange={(e) =>
                        setValues((prev) => ({
                          ...prev,
                          [item.key]: e.target.value,
                        }))
                      }
                      options={[
                        { value: "true", label: "Enabled (true)" },
                        { value: "false", label: "Disabled (false)" },
                      ]}
                    />
                  );
                }
                return (
                  <Input
                    key={item.key}
                    label={item.key}
                    hint={item.description}
                    value={values[item.key] ?? item.value}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        [item.key]: e.target.value,
                      }))
                    }
                  />
                );
              })}
              <Button
                type="submit"
                variant="primary"
                loading={saving}
                leftIcon={<Save className="h-4 w-4" />}
              >
                Save Governance Settings
              </Button>
            </form>
          )}
        </GlassCard>

        <GlassCard className="space-y-4">
          <h2 className="text-section-title">Provision Administrator</h2>
          <p className="text-xs leading-relaxed text-ink-secondary">
            Only authenticated Administrators can provision additional Admin accounts.
            Public registration remains strictly disabled for ADMIN.
          </p>
          <form onSubmit={(e) => void handleProvisionAdmin(e)} className="space-y-4">
            <Input
              label="Administrator Full Name"
              required
              value={adminName}
              onChange={(e) => setAdminName(e.target.value)}
            />
            <Input
              label="Administrator Email"
              type="email"
              required
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
            />
            <Input
              label="Initial Strong Password"
              type="password"
              required
              hint="Min 8 chars with uppercase, lowercase, number, and symbol."
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
            />
            <Button
              type="submit"
              variant="secondary"
              loading={provisioning}
              leftIcon={<ShieldPlus className="h-4 w-4" />}
            >
              Provision Admin Account
            </Button>
          </form>
        </GlassCard>
      </div>
    </div>
  );
}
