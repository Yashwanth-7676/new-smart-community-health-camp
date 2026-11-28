export type AIConversationMode =
  | "GENERAL"
  | "CAMP_DISCOVERY"
  | "CONSULTATION_PREP"
  | "DOCUMENT_EXPLAIN"
  | "ROLE_GUIDANCE";

export type AIMessageSender = "USER" | "ASSISTANT";

export type AISafetyFlag =
  | "NONE"
  | "EMERGENCY"
  | "DIAGNOSIS_BLOCKED"
  | "PRESCRIPTION_BLOCKED"
  | "INJECTION_DEFLECTED"
  | "DOCUMENT_UNAVAILABLE";

export interface AIReferenceLink {
  label: string;
  url: string;
  source_type: string;
}

export interface AICapabilities {
  provider: string;
  model: string;
  provider_configured: boolean;
  retention_days: number;
  max_input_chars: number;
  role: string;
  allowed_modes: AIConversationMode[];
  safety_disclaimers: string[];
  privacy_notice: string;
}

export interface AIConversationSummary {
  id: string;
  title: string;
  context_mode: AIConversationMode;
  last_message_at: string;
  expires_at: string;
  created_at: string;
}

export interface AIMessageItem {
  id: string;
  conversation_id: string;
  sender_role: AIMessageSender;
  content: string;
  safety_flag: AISafetyFlag;
  references: AIReferenceLink[];
  provider_used: string | null;
  model_used: string | null;
  fallback_used: boolean;
  created_at: string;
}

export interface AIConversationDetail {
  conversation: AIConversationSummary;
  messages: AIMessageItem[];
}

export interface AIChatRequest {
  message: string;
  conversation_id?: string | null;
  context_mode: AIConversationMode;
  include_personal_context: boolean;
  document_id?: string | null;
  camp_search?: string | null;
}

export interface AIChatResponse {
  conversation: AIConversationSummary;
  user_message: AIMessageItem;
  assistant_message: AIMessageItem;
  provider_status: string;
  fallback_used: boolean;
  safety_flag: AISafetyFlag;
  emergency_guidance_triggered: boolean;
}

export interface AIUsageSummary {
  total_requests: number;
  live_ai_requests: number;
  fallback_or_degraded_requests: number;
  emergency_interceptions: number;
  safety_guardrail_interceptions: number;
  error_requests: number;
  total_input_tokens: number;
  total_output_tokens: number;
  retention_days: number;
  recent_events: Array<{
    id: string;
    provider: string;
    model: string;
    status: string;
    error_code: string | null;
    safety_event: string | null;
    latency_ms: number;
    created_at: string;
  }>;
}
