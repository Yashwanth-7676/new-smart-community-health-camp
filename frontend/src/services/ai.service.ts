import { APP_META } from "@/constants/theme";
import { apiRequest, getAccessToken } from "@/services/api-client";
import type {
  AICapabilities,
  AIChatRequest,
  AIChatResponse,
  AIConversationDetail,
  AIConversationMode,
  AIConversationSummary,
  AISafetyFlag,
  AIUsageSummary,
} from "@/types/ai";

export async function fetchAICapabilities(): Promise<AICapabilities> {
  return apiRequest<AICapabilities>("/ai/capabilities", { cache: "no-store" });
}

export async function fetchAIConversations(): Promise<AIConversationSummary[]> {
  return apiRequest<AIConversationSummary[]>("/ai/conversations", { cache: "no-store" });
}

export async function createAIConversation(payload: {
  title: string;
  context_mode: AIConversationMode;
}): Promise<AIConversationSummary> {
  return apiRequest<AIConversationSummary>("/ai/conversations", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchAIConversationDetail(
  conversationId: string
): Promise<AIConversationDetail> {
  return apiRequest<AIConversationDetail>(`/ai/conversations/${conversationId}`, {
    cache: "no-store",
  });
}

export async function renameAIConversation(
  conversationId: string,
  title: string
): Promise<AIConversationSummary> {
  return apiRequest<AIConversationSummary>(`/ai/conversations/${conversationId}`, {
    method: "PATCH",
    body: JSON.stringify({ title }),
  });
}

export async function deleteAIConversation(
  conversationId: string
): Promise<{ message: string }> {
  return apiRequest<{ message: string }>(`/ai/conversations/${conversationId}`, {
    method: "DELETE",
  });
}

export async function clearAllAIConversations(): Promise<{ message: string }> {
  return apiRequest<{ message: string }>("/ai/conversations", {
    method: "DELETE",
  });
}

export async function sendAIChatMessage(payload: AIChatRequest): Promise<AIChatResponse> {
  return apiRequest<AIChatResponse>("/ai/chat", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchAIUsageSummary(): Promise<AIUsageSummary> {
  return apiRequest<AIUsageSummary>("/ai/usage", { cache: "no-store" });
}

export async function streamAIChatMessage(
  payload: AIChatRequest,
  handlers: {
    onMeta?: (meta: {
      conversation_id: string;
      provider_status: string;
      fallback_used: boolean;
      safety_flag: AISafetyFlag;
      emergency_guidance_triggered: boolean;
    }) => void;
    onChunk?: (delta: string) => void;
    onDone?: (response: AIChatResponse) => void;
  },
  signal?: AbortSignal
): Promise<AIChatResponse> {
  const token = getAccessToken();
  const res = await fetch(`${APP_META.apiBaseUrl}/ai/chat/stream`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    let msg = `Assistant request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { detail?: string };
      if (errBody.detail) msg = errBody.detail;
    } catch {
      // ignore parse failure
    }
    throw new Error(msg);
  }

  if (!res.body) {
    return sendAIChatMessage(payload);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResponse: AIChatResponse | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const raw of lines) {
      const trimmed = raw.trim();
      if (!trimmed.startsWith("data: ")) continue;
      try {
        const parsed = JSON.parse(trimmed.slice(6)) as {
          type: string;
          delta?: string;
          response?: AIChatResponse;
          conversation_id?: string;
          provider_status?: string;
          fallback_used?: boolean;
          safety_flag?: AISafetyFlag;
          emergency_guidance_triggered?: boolean;
        };
        if (parsed.type === "meta" && parsed.conversation_id) {
          handlers.onMeta?.({
            conversation_id: parsed.conversation_id,
            provider_status: parsed.provider_status ?? "SUCCESS",
            fallback_used: Boolean(parsed.fallback_used),
            safety_flag: parsed.safety_flag ?? "NONE",
            emergency_guidance_triggered: Boolean(parsed.emergency_guidance_triggered),
          });
        } else if (parsed.type === "chunk" && parsed.delta) {
          handlers.onChunk?.(parsed.delta);
        } else if (parsed.type === "done" && parsed.response) {
          finalResponse = parsed.response;
          handlers.onDone?.(parsed.response);
        }
      } catch {
        // ignore partial frame
      }
    }
  }

  if (!finalResponse) {
    throw new Error("Assistant stream closed before completion.");
  }
  return finalResponse;
}
