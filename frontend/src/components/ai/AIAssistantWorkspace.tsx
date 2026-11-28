"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  Compass,
  ExternalLink,
  FileText,
  History,
  Pencil,
  PhoneCall,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/data-display/Badge";
import { Alert } from "@/components/feedback/Alert";
import { Spinner } from "@/components/feedback/Spinner";
import { EmptyState } from "@/components/feedback/States";
import { useToast } from "@/components/feedback/Toast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/FormControls";
import { GlassCard } from "@/components/ui/GlassCard";
import {
  clearAllAIConversations,
  createAIConversation,
  deleteAIConversation,
  fetchAICapabilities,
  fetchAIConversationDetail,
  fetchAIConversations,
  renameAIConversation,
  streamAIChatMessage,
} from "@/services/ai.service";
import { extractApiErrorMessage } from "@/services/api-client";
import { fetchPatientClinicalDocuments } from "@/services/clinical.service";
import type {
  AICapabilities,
  AIConversationMode,
  AIConversationSummary,
  AIMessageItem,
} from "@/types/ai";
import type { ClinicalDocumentItem } from "@/types/clinical";

type AIRoleMode = "PATIENT" | "DOCTOR" | "ORGANIZER" | "VOLUNTEER" | "ADMIN";

interface AIAssistantWorkspaceProps {
  roleMode: AIRoleMode;
}

const MODE_LABELS: Record<AIConversationMode, string> = {
  GENERAL: "General Support",
  CAMP_DISCOVERY: "Camp Discovery",
  CONSULTATION_PREP: "Consultation Prep",
  DOCUMENT_EXPLAIN: "Document Explainer",
  ROLE_GUIDANCE: "Role Workflow Guide",
};

const QUICK_PROMPTS: Record<
  AIRoleMode,
  Array<{ label: string; mode: AIConversationMode; prompt: string }>
> = {
  PATIENT: [
    {
      label: "Find Upcoming Health Camps",
      mode: "CAMP_DISCOVERY",
      prompt:
        "Show upcoming health camps with available spots and explain how I can register.",
    },
    {
      label: "Prepare for Doctor Visit",
      mode: "CONSULTATION_PREP",
      prompt:
        "Help me prepare questions, symptoms checklist, and documents to bring for my upcoming consultation.",
    },
    {
      label: "Explain Blood Pressure Basics",
      mode: "GENERAL",
      prompt: "What does systolic and diastolic blood pressure mean in simple terms?",
    },
    {
      label: "Reschedule & Prescriptions Guide",
      mode: "GENERAL",
      prompt:
        "How do I find my prescriptions and reschedule an appointment in my portal?",
    },
  ],
  DOCTOR: [
    {
      label: "Consultation Documentation Checklist",
      mode: "CONSULTATION_PREP",
      prompt:
        "Provide a structured documentation checklist for recording vitals, assessment, and follow-up instructions cleanly.",
    },
    {
      label: "Explain Follow-Up Workflow",
      mode: "ROLE_GUIDANCE",
      prompt:
        "How do clinical follow-ups, prescriptions, and patient record versioning interact?",
    },
  ],
  ORGANIZER: [
    {
      label: "Camp Launch Checklist",
      mode: "ROLE_GUIDANCE",
      prompt:
        "Walk me through preparing a camp lifecycle state transition, assigning doctors/volunteers, and QR check-in readiness.",
    },
    {
      label: "Announcement & Reminder Workflow",
      mode: "CAMP_DISCOVERY",
      prompt: "How should organizers coordinate camp announcements and check-in queues?",
    },
  ],
  VOLUNTEER: [
    {
      label: "QR Desk & Manual Lookup Guide",
      mode: "ROLE_GUIDANCE",
      prompt:
        "Explain the field steps for scanning patient QR passes, handling duplicate scans, and manual check-in lookup.",
    },
    {
      label: "Camp Operational Tasks",
      mode: "CAMP_DISCOVERY",
      prompt: "How do I update my assigned volunteer task status or report a camp issue?",
    },
  ],
  ADMIN: [
    {
      label: "Verification & Governance Guide",
      mode: "ROLE_GUIDANCE",
      prompt:
        "Summarize the workflow for doctor/organizer approvals, camp monitoring, and audit compliance.",
    },
    {
      label: "Camp Oversight Summary",
      mode: "CAMP_DISCOVERY",
      prompt: "Show upcoming health camps and explain notification oversight controls.",
    },
  ],
};

export function AIAssistantWorkspace({ roleMode }: AIAssistantWorkspaceProps) {
  const { pushToast } = useToast();
  const [capabilities, setCapabilities] = useState<AICapabilities | null>(null);
  const [conversations, setConversations] = useState<AIConversationSummary[]>([]);
  const [activeConv, setActiveConv] = useState<AIConversationSummary | null>(null);
  const [messages, setMessages] = useState<AIMessageItem[]>([]);
  const [documents, setDocuments] = useState<ClinicalDocumentItem[]>([]);

  const [contextMode, setContextMode] = useState<AIConversationMode>("GENERAL");
  const [includePersonalContext, setIncludePersonalContext] = useState(
    roleMode === "PATIENT"
  );
  const [selectedDocId, setSelectedDocId] = useState("");
  const [draftMessage, setDraftMessage] = useState("");

  const [loadingInit, setLoadingInit] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [streamingDraft, setStreamingDraft] = useState("");
  const [lastFailedPayload, setLastFailedPayload] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [emergencyActive, setEmergencyActive] = useState(false);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");

  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoadingInit(true);
    try {
      const [caps, convList] = await Promise.all([
        fetchAICapabilities(),
        fetchAIConversations(),
      ]);
      setCapabilities(caps);
      setConversations(convList);
      if (roleMode === "PATIENT") {
        fetchPatientClinicalDocuments()
          .then((docs) => setDocuments(docs))
          .catch(() => setDocuments([]));
      }
      if (convList.length > 0) {
        const detail = await fetchAIConversationDetail(convList[0].id);
        setActiveConv(detail.conversation);
        setMessages(detail.messages);
        setEmergencyActive(detail.messages.some((m) => m.safety_flag === "EMERGENCY"));
      }
    } catch (err) {
      pushToast({
        title: "AI Assistant unavailable",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoadingInit(false);
    }
  }, [pushToast, roleMode]);

  useEffect(() => {
    void loadWorkspace();
    return () => abortRef.current?.abort();
  }, [loadWorkspace]);

  useEffect(() => {
    if (typeof endRef.current?.scrollIntoView === "function") {
      endRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, streamingDraft]);

  const handleSelectConversation = async (convId: string) => {
    setLoadingThread(true);
    setErrorBanner(null);
    try {
      const detail = await fetchAIConversationDetail(convId);
      setActiveConv(detail.conversation);
      setMessages(detail.messages);
      setContextMode(detail.conversation.context_mode);
      setEmergencyActive(detail.messages.some((m) => m.safety_flag === "EMERGENCY"));
    } catch (err) {
      pushToast({
        title: "Cannot open conversation",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    } finally {
      setLoadingThread(false);
    }
  };

  const handleNewConversation = async () => {
    try {
      const created = await createAIConversation({
        title: `New ${MODE_LABELS[contextMode]} Session`,
        context_mode: contextMode,
      });
      setConversations((prev) => [created, ...prev]);
      setActiveConv(created);
      setMessages([]);
      setEmergencyActive(false);
      setErrorBanner(null);
    } catch (err) {
      pushToast({
        title: "Cannot start conversation",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleRenameSubmit = async (convId: string) => {
    if (!renameText.trim()) return;
    try {
      const updated = await renameAIConversation(convId, renameText.trim());
      setConversations((prev) => prev.map((c) => (c.id === convId ? updated : c)));
      if (activeConv?.id === convId) setActiveConv(updated);
      setRenamingId(null);
      setRenameText("");
    } catch (err) {
      pushToast({
        title: "Rename failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await deleteAIConversation(convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConv?.id === convId) {
        setActiveConv(null);
        setMessages([]);
        setEmergencyActive(false);
      }
      pushToast({ title: "Conversation deleted", tone: "info" });
    } catch (err) {
      pushToast({
        title: "Delete failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const handleClearHistory = async () => {
    try {
      await clearAllAIConversations();
      setConversations([]);
      setActiveConv(null);
      setMessages([]);
      setEmergencyActive(false);
      pushToast({ title: "Conversation history cleared", tone: "success" });
    } catch (err) {
      pushToast({
        title: "Clear history failed",
        description: extractApiErrorMessage(err),
        tone: "error",
      });
    }
  };

  const submitMessage = async (textToSend: string, modeOverride?: AIConversationMode) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;

    const chosenMode = modeOverride ?? contextMode;
    setSending(true);
    setErrorBanner(null);
    setLastFailedPayload(null);
    setStreamingDraft("");

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await streamAIChatMessage(
        {
          message: trimmed,
          conversation_id: activeConv?.id ?? null,
          context_mode: chosenMode,
          include_personal_context:
            roleMode === "PATIENT" ? includePersonalContext : false,
          document_id: roleMode === "PATIENT" && selectedDocId ? selectedDocId : null,
        },
        {
          onMeta: (meta) => {
            if (meta.emergency_guidance_triggered) {
              setEmergencyActive(true);
            }
          },
          onChunk: (delta) => {
            setStreamingDraft((prev) => prev + delta);
          },
        },
        controller.signal
      );

      setActiveConv(res.conversation);
      setConversations((prev) => {
        const others = prev.filter((c) => c.id !== res.conversation.id);
        return [res.conversation, ...others];
      });
      setMessages((prev) => [...prev, res.user_message, res.assistant_message]);
      setDraftMessage("");
      setStreamingDraft("");
      if (res.emergency_guidance_triggered) {
        setEmergencyActive(true);
      }
    } catch (err) {
      const errMsg = extractApiErrorMessage(err);
      setErrorBanner(errMsg);
      setLastFailedPayload(trimmed);
      setStreamingDraft("");
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitMessage(draftMessage);
  };

  const allowedModes = capabilities?.allowed_modes ?? ["GENERAL"];
  const prompts = QUICK_PROMPTS[roleMode];

  return (
    <div className="space-y-5">
      {/* Header + Provider Readiness */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-page-title">AI Healthcare Assistant</h1>
            <Badge
              tone={capabilities?.provider_configured ? "emerald" : "amber"}
              label={
                capabilities?.provider_configured
                  ? `Live AI Ready · ${capabilities.model}`
                  : "Provider Unconfigured · Safe Platform Fallback"
              }
            />
            <Badge tone="cyan" label={`${roleMode} Scope`} />
          </div>
          <p className="text-sm text-ink-secondary">
            Clinical-safety-guarded support for platform guidance, camp discovery,
            consultation preparation, and authorized plain-language summaries.
          </p>
        </div>

        <Button
          size="sm"
          variant="primary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => void handleNewConversation()}
        >
          New Conversation
        </Button>
      </div>

      {/* Mandatory Clinical Safety Disclaimer */}
      <Alert
        variant="info"
        title="Clinical Safety & Privacy Boundary"
        description={
          capabilities?.safety_disclaimers.join(" ") ??
          "Informational & administrative support only — NOT a doctor or diagnostic tool. Never use for emergencies (dial 112 in India)."
        }
      />

      {/* Immediate Urgent Emergency Card when triggered */}
      {emergencyActive && (
        <GlassCard className="border-critical-crimson/70 bg-critical-crimson/15 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <PhoneCall className="mt-0.5 h-5 w-5 shrink-0 text-rose-300" />
              <div>
                <h2 className="font-display text-sm font-bold text-rose-100">
                  URGENT MEDICAL SAFETY NOTICE — CALL EMERGENCY SERVICES (112 IN INDIA)
                </h2>
                <p className="text-xs text-rose-100/90">
                  Do not wait for automated messages if you have severe chest pain,
                  breathing difficulty, severe bleeding, stroke symptoms, or immediate
                  self-harm risk. This platform has NOT contacted emergency services on
                  your behalf.
                </p>
              </div>
            </div>
            <Badge tone="crimson" label="Immediate Care Recommended" />
          </div>
        </GlassCard>
      )}

      {/* Main Split Workspace: History + Active Chat */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* Conversation History Sidebar */}
        <GlassCard className="flex flex-col justify-between space-y-4 p-4 lg:col-span-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-display text-sm font-semibold text-ink-primary">
                <History className="h-4 w-4 text-neon-cyan" />
                Conversation History
              </span>
              {conversations.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleClearHistory()}
                >
                  Clear All
                </Button>
              )}
            </div>

            {loadingInit ? (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ) : conversations.length === 0 ? (
              <EmptyState
                icon={<Bot className="h-5 w-5" />}
                title="No Conversations Yet"
                description="Start a new conversation or select a guided prompt."
              />
            ) : (
              <ul className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {conversations.map((conv) => {
                  const isActive = activeConv?.id === conv.id;
                  return (
                    <li
                      key={conv.id}
                      className={`rounded-xl border p-2.5 transition ${
                        isActive
                          ? "border-neon-cyan/50 bg-neon-cyan/10"
                          : "border-white/10 bg-deep-navy/60 hover:border-white/20"
                      }`}
                    >
                      {renamingId === conv.id ? (
                        <div className="space-y-2">
                          <Input
                            label="Conversation Title"
                            value={renameText}
                            onChange={(e) => setRenameText(e.target.value)}
                          />
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => void handleRenameSubmit(conv.id)}
                            >
                              Save
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setRenamingId(null)}
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            className="min-w-0 flex-1 text-left"
                            onClick={() => void handleSelectConversation(conv.id)}
                          >
                            <p className="truncate text-xs font-semibold text-ink-primary">
                              {conv.title}
                            </p>
                            <p className="mt-0.5 text-[11px] text-ink-muted">
                              {MODE_LABELS[conv.context_mode]} ·{" "}
                              {new Date(conv.last_message_at).toLocaleString()}
                            </p>
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Rename ${conv.title}`}
                              className="rounded p-1 text-ink-muted hover:bg-white/10 hover:text-ink-primary"
                              onClick={() => {
                                setRenamingId(conv.id);
                                setRenameText(conv.title);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete ${conv.title}`}
                              className="rounded p-1 text-rose-300 hover:bg-rose-500/15"
                              onClick={() => void handleDeleteConversation(conv.id)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {capabilities && (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-[11px] text-ink-muted">
              <p className="flex items-center gap-1.5 font-semibold text-ink-secondary">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                Privacy & Retention Policy
              </p>
              <p className="mt-1">{capabilities.privacy_notice}</p>
            </div>
          )}
        </GlassCard>

        {/* Active Chat Thread + Controls */}
        <GlassCard className="flex flex-col space-y-4 p-4 lg:col-span-8">
          {/* Guided Quick Prompts */}
          <div className="flex flex-wrap gap-2">
            {prompts.map((qp) => (
              <Button
                key={qp.label}
                size="sm"
                variant="outline"
                disabled={sending}
                leftIcon={<Sparkles className="h-3.5 w-3.5 text-neon-cyan" />}
                onClick={() => {
                  setContextMode(qp.mode);
                  void submitMessage(qp.prompt, qp.mode);
                }}
              >
                {qp.label}
              </Button>
            ))}
          </div>

          {/* Role Context & Authorized Document Controls */}
          <div className="grid gap-3 rounded-xl border border-white/10 bg-deep-navy/70 p-3 sm:grid-cols-2 lg:grid-cols-3">
            <Select
              label="Assistant Mode"
              value={contextMode}
              onChange={(e) => setContextMode(e.target.value as AIConversationMode)}
              options={allowedModes.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
            />

            {roleMode === "PATIENT" && (
              <>
                <Select
                  label="Explain Permitted Document (Optional)"
                  value={selectedDocId}
                  onChange={(e) => {
                    setSelectedDocId(e.target.value);
                    if (e.target.value) setContextMode("DOCUMENT_EXPLAIN");
                  }}
                  options={[
                    { value: "", label: "No specific document selected" },
                    ...documents.map((d) => ({
                      value: d.id,
                      label: `${d.title} (${d.document_reference})`,
                    })),
                  ]}
                />
                <div className="flex items-end pb-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                    <input
                      type="checkbox"
                      checked={includePersonalContext}
                      onChange={(e) => setIncludePersonalContext(e.target.checked)}
                    />
                    Include my schedule &amp; registration summary
                  </label>
                </div>
              </>
            )}
          </div>

          {/* Message Stream Viewport */}
          <div
            aria-live="polite"
            className="min-h-[300px] max-h-[430px] space-y-3 overflow-y-auto rounded-xl border border-white/10 bg-midnight/70 p-4"
          >
            {loadingThread ? (
              <div className="flex justify-center py-12">
                <Spinner />
              </div>
            ) : messages.length === 0 && !streamingDraft ? (
              <EmptyState
                icon={<Compass className="h-5 w-5" />}
                title="Ask a Question or Choose a Prompt"
                description="Ask about health camps, consultation preparation, general medical terms, or authorized documents."
              />
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl border p-3.5 text-sm ${
                    m.sender_role === "USER"
                      ? "ml-auto max-w-[85%] border-electric-blue/40 bg-electric-blue/15 text-ink-primary"
                      : m.safety_flag === "EMERGENCY"
                        ? "border-critical-crimson/60 bg-critical-crimson/15 text-rose-100"
                        : "max-w-[92%] border-white/10 bg-surface-elevated/90 text-ink-primary"
                  }`}
                >
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                    <span className="font-semibold text-ink-secondary">
                      {m.sender_role === "USER" ? "You" : "PulseCamp Assistant"}
                    </span>
                    <span>{new Date(m.created_at).toLocaleTimeString()}</span>
                    {m.safety_flag !== "NONE" && (
                      <Badge
                        tone={m.safety_flag === "EMERGENCY" ? "crimson" : "amber"}
                        label={m.safety_flag.replaceAll("_", " ")}
                      />
                    )}
                    {m.sender_role === "ASSISTANT" && m.fallback_used && (
                      <Badge tone="neutral" label="Safe Platform Fallback" />
                    )}
                    {m.sender_role === "ASSISTANT" && m.provider_used && (
                      <Badge
                        tone="cyan"
                        label={`${m.provider_used} · ${m.model_used ?? "model"}`}
                      />
                    )}
                  </div>

                  <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>

                  {m.references.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-white/10 pt-2">
                      {m.references.map((ref) => (
                        <Link
                          key={`${ref.url}-${ref.label}`}
                          href={ref.url}
                          className="inline-flex items-center gap-1 rounded-lg border border-neon-cyan/30 bg-neon-cyan/10 px-2.5 py-1 text-xs font-medium text-neon-cyan hover:bg-neon-cyan/20"
                        >
                          <FileText className="h-3 w-3" />
                          <span>{ref.label}</span>
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}

            {streamingDraft && (
              <div className="max-w-[92%] rounded-xl border border-neon-cyan/35 bg-surface-elevated/90 p-3.5 text-sm">
                <p className="mb-1 text-xs font-semibold text-neon-cyan">
                  Generating Response...
                </p>
                <p className="whitespace-pre-wrap leading-relaxed">{streamingDraft}</p>
              </div>
            )}

            {sending && !streamingDraft && (
              <div className="flex items-center gap-2 text-xs text-ink-secondary">
                <Spinner size="sm" />
                <span>Evaluating clinical safety rules &amp; platform context...</span>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {errorBanner && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-critical-crimson/45 bg-critical-crimson/10 p-3 text-xs text-rose-200">
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {errorBanner}
              </span>
              {lastFailedPayload && (
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                  onClick={() => void submitMessage(lastFailedPayload)}
                >
                  Retry
                </Button>
              )}
            </div>
          )}

          {/* Accessible Composer */}
          <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-2">
            <label
              htmlFor="ai-assistant-prompt"
              className="block text-xs font-medium text-ink-secondary"
            >
              Ask a question (Ctrl/Cmd + Enter to send · Max{" "}
              {capabilities?.max_input_chars ?? 2000} characters)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <textarea
                id="ai-assistant-prompt"
                rows={2}
                value={draftMessage}
                maxLength={capabilities?.max_input_chars ?? 2000}
                onChange={(e) => setDraftMessage(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void submitMessage(draftMessage);
                  }
                }}
                placeholder="Ask about upcoming health camps, appointment preparation, general health terms, or your documents..."
                className="glass-control min-h-[56px] flex-1 rounded-xl px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-neon-cyan focus:outline-none"
              />
              <Button
                type="submit"
                variant="primary"
                disabled={sending || !draftMessage.trim()}
                leftIcon={<Send className="h-4 w-4" />}
              >
                Send
              </Button>
            </div>
            <p className="flex items-center gap-1.5 text-[11px] text-ink-muted">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
              General guidance only. Always consult a qualified doctor for diagnosis or
              medication decisions.
            </p>
          </form>
        </GlassCard>
      </div>
    </div>
  );
}
