import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DoctorAIAssistantPage from "@/app/dashboard/doctor/ai-assistant/page";
import PatientAIAssistantPage from "@/app/dashboard/patient/ai-assistant/page";
import { ToastProvider } from "@/components/feedback/Toast";
import * as aiService from "@/services/ai.service";
import * as clinicalService from "@/services/clinical.service";
import type {
  AICapabilities,
  AIChatResponse,
  AIConversationSummary,
  AIMessageItem,
} from "@/types/ai";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/services/ai.service", () => ({
  fetchAICapabilities: vi.fn(),
  fetchAIConversations: vi.fn(),
  createAIConversation: vi.fn(),
  fetchAIConversationDetail: vi.fn(),
  renameAIConversation: vi.fn(),
  deleteAIConversation: vi.fn(),
  clearAllAIConversations: vi.fn(),
  streamAIChatMessage: vi.fn(),
}));

vi.mock("@/services/clinical.service", () => ({
  fetchPatientClinicalDocuments: vi.fn(),
}));

const mockedAI = vi.mocked(aiService);
const mockedClinical = vi.mocked(clinicalService);

const PATIENT_CAPS: AICapabilities = {
  provider: "gemini",
  model: "gemini-2.5-flash",
  provider_configured: true,
  retention_days: 30,
  max_input_chars: 2000,
  role: "PATIENT",
  allowed_modes: ["GENERAL", "CAMP_DISCOVERY", "CONSULTATION_PREP", "DOCUMENT_EXPLAIN"],
  safety_disclaimers: [
    "Informational support only — NOT a doctor.",
    "Call 112 (India) for emergencies.",
  ],
  privacy_notice: "AES-256-GCM encrypted and retained up to 30 days.",
};

const CONV_1: AIConversationSummary = {
  id: "conv-1",
  title: "Camp Registration Question",
  context_mode: "CAMP_DISCOVERY",
  last_message_at: "2026-12-01T10:00:00Z",
  expires_at: "2026-12-31T10:00:00Z",
  created_at: "2026-12-01T09:55:00Z",
};

const USER_MSG: AIMessageItem = {
  id: "msg-u1",
  conversation_id: "conv-1",
  sender_role: "USER",
  content: "Show upcoming camps",
  safety_flag: "NONE",
  references: [],
  provider_used: null,
  model_used: null,
  fallback_used: false,
  created_at: "2026-12-01T10:00:00Z",
};

const ASST_MSG: AIMessageItem = {
  id: "msg-a1",
  conversation_id: "conv-1",
  sender_role: "ASSISTANT",
  content: "Riverview Preventive Camp has 24 open spots.",
  safety_flag: "NONE",
  references: [
    {
      label: "View Camp: Riverview Preventive Camp",
      url: "/dashboard/patient/camps/camp-1",
      source_type: "camp",
    },
  ],
  provider_used: "gemini",
  model_used: "gemini-2.5-flash",
  fallback_used: false,
  created_at: "2026-12-01T10:00:01Z",
};

describe("Step 18 AI Healthcare Assistant UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedAI.fetchAICapabilities.mockResolvedValue(PATIENT_CAPS);
    mockedAI.fetchAIConversations.mockResolvedValue([CONV_1]);
    mockedAI.fetchAIConversationDetail.mockResolvedValue({
      conversation: CONV_1,
      messages: [USER_MSG, ASST_MSG],
    });
    mockedClinical.fetchPatientClinicalDocuments.mockResolvedValue([
      {
        id: "doc-1",
        document_reference: "DOC-9001",
        patient_user_id: "pat-1",
        patient_name: "Patient One",
        patient_code: "PAT-001",
        medical_record_id: null,
        consultation_id: null,
        camp_id: null,
        camp_title: null,
        uploaded_by_user_id: "doc-1",
        uploaded_by_name: "Dr. Alpha",
        category: "LAB_RESULT",
        title: "Glucose Panel",
        original_filename: "glucose.txt",
        mime_type: "text/plain",
        size_bytes: 120,
        sha256_checksum: "abc123",
        notes: null,
        created_at: "2026-12-01T09:00:00Z",
      },
    ]);
    mockedAI.createAIConversation.mockResolvedValue({
      ...CONV_1,
      id: "conv-2",
      title: "New General Support Session",
      context_mode: "GENERAL",
    });
    mockedAI.renameAIConversation.mockResolvedValue({
      ...CONV_1,
      title: "Updated Camp Notes",
    });
    mockedAI.deleteAIConversation.mockResolvedValue({ message: "deleted" });
    mockedAI.clearAllAIConversations.mockResolvedValue({ message: "cleared" });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders patient AI assistant, handles streaming, emergency guidance, retry, and history actions", async () => {
    render(
      <ToastProvider>
        <PatientAIAssistantPage />
      </ToastProvider>
    );

    await waitFor(() =>
      expect(screen.getByText("Camp Registration Question")).toBeInTheDocument()
    );
    expect(screen.getByText(/Live AI Ready/i)).toBeInTheDocument();
    expect(
      screen.getByText("Riverview Preventive Camp has 24 open spots.")
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Explain Permitted Document/i)).toBeInTheDocument();

    // Streaming chat + emergency notice
    const emergencyResponse: AIChatResponse = {
      conversation: CONV_1,
      user_message: { ...USER_MSG, id: "msg-u2", content: "Severe chest pain" },
      assistant_message: {
        ...ASST_MSG,
        id: "msg-a2",
        safety_flag: "EMERGENCY",
        fallback_used: true,
        provider_used: null,
        content: "Call 112 immediately. Platform has NOT contacted emergency services.",
      },
      provider_status: "EMERGENCY_BYPASS",
      fallback_used: true,
      safety_flag: "EMERGENCY",
      emergency_guidance_triggered: true,
    };
    mockedAI.streamAIChatMessage.mockImplementationOnce(async (_p, handlers) => {
      handlers.onMeta?.({
        conversation_id: "conv-1",
        provider_status: "EMERGENCY_BYPASS",
        fallback_used: true,
        safety_flag: "EMERGENCY",
        emergency_guidance_triggered: true,
      });
      handlers.onChunk?.("Call 112 immediately.");
      return emergencyResponse;
    });

    const input = screen.getByLabelText(/Ask a question/i);
    fireEvent.change(input, { target: { value: "Severe chest pain" } });
    fireEvent.click(screen.getByRole("button", { name: /^Send$/i }));

    await waitFor(() =>
      expect(screen.getByText(/URGENT MEDICAL SAFETY NOTICE/i)).toBeInTheDocument()
    );

    // Failed request displays Retry button and retries cleanly
    mockedAI.streamAIChatMessage.mockRejectedValueOnce(new Error("Upstream timeout"));
    fireEvent.change(input, { target: { value: "What is BP?" } });
    fireEvent.keyDown(input, { key: "Enter", ctrlKey: true });

    await waitFor(() => expect(screen.getByText("Upstream timeout")).toBeInTheDocument());

    mockedAI.streamAIChatMessage.mockResolvedValueOnce({
      ...emergencyResponse,
      user_message: { ...USER_MSG, id: "msg-u3", content: "What is BP?" },
      emergency_guidance_triggered: false,
      safety_flag: "NONE",
      assistant_message: {
        ...ASST_MSG,
        id: "msg-a3",
        content: "Blood pressure measures arterial pressure.",
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    await waitFor(() =>
      expect(
        screen.getByText("Blood pressure measures arterial pressure.")
      ).toBeInTheDocument()
    );

    // New, Rename, and Delete conversation
    fireEvent.click(screen.getByRole("button", { name: /New Conversation/i }));
    await waitFor(() => expect(mockedAI.createAIConversation).toHaveBeenCalled());

    fireEvent.click(
      screen.getByRole("button", { name: "Rename Camp Registration Question" })
    );
    fireEvent.change(screen.getByLabelText(/Conversation Title/i), {
      target: { value: "Updated Camp Notes" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));
    await waitFor(() =>
      expect(mockedAI.renameAIConversation).toHaveBeenCalledWith(
        "conv-1",
        "Updated Camp Notes"
      )
    );

    fireEvent.click(screen.getByRole("button", { name: "Delete Updated Camp Notes" }));
    await waitFor(() =>
      expect(mockedAI.deleteAIConversation).toHaveBeenCalledWith("conv-1")
    );
  });

  it("renders role-scoped doctor workspace without patient document explainer", async () => {
    mockedAI.fetchAICapabilities.mockResolvedValue({
      ...PATIENT_CAPS,
      role: "DOCTOR",
      provider_configured: false,
      allowed_modes: ["GENERAL", "CONSULTATION_PREP", "ROLE_GUIDANCE"],
    });
    mockedAI.fetchAIConversations.mockResolvedValue([]);

    render(
      <ToastProvider>
        <DoctorAIAssistantPage />
      </ToastProvider>
    );

    await waitFor(() => expect(screen.getByText(/DOCTOR Scope/i)).toBeInTheDocument());
    expect(
      screen.getByText(/Provider Unconfigured · Safe Platform Fallback/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Consultation Documentation Checklist")).toBeInTheDocument();
    expect(
      screen.queryByLabelText(/Explain Permitted Document/i)
    ).not.toBeInTheDocument();
    expect(mockedClinical.fetchPatientClinicalDocuments).not.toHaveBeenCalled();
  });
});
