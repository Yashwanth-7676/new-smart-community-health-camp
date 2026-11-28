"""Provider-independent LLM adapter using httpx with strict timeout, quota & error handling."""

import time
from dataclasses import dataclass
from typing import Protocol

import httpx

from app.core.config import Settings, get_settings


class AIProviderError(Exception):
    """Typed non-secret error raised when live AI generation cannot complete."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass
class AIProviderResult:
    """Structured output returned by an upstream AI provider."""

    content: str
    provider: str
    model: str
    input_tokens: int = 0
    output_tokens: int = 0
    latency_ms: int = 0
    is_live_provider: bool = True


class AIProviderClient(Protocol):
    """Protocol implemented by Gemini, OpenAI, or dependency-injected test doubles."""

    async def generate(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        history: list[tuple[str, str]],
        max_output_tokens: int,
        timeout_seconds: float,
    ) -> AIProviderResult:
        """Execute one bounded chat completion call."""
        ...


class HTTPXAIProviderClient:
    """Real HTTP provider client supporting Google Gemini and OpenAI Chat Completions APIs."""

    def __init__(
        self,
        *,
        provider: str,
        api_key: str,
        model: str,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.provider = provider
        self.api_key = api_key
        self.model = model
        self._transport = transport

    async def generate(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        history: list[tuple[str, str]],
        max_output_tokens: int,
        timeout_seconds: float,
    ) -> AIProviderResult:
        if not self.api_key.strip():
            raise AIProviderError("UNCONFIGURED", "Live AI API key is not configured.")

        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(
                timeout=timeout_seconds, transport=self._transport
            ) as client:
                if self.provider == "gemini":
                    return await self._call_gemini(
                        client, system_prompt, user_prompt, history, max_output_tokens, started
                    )
                if self.provider == "openai":
                    return await self._call_openai(
                        client, system_prompt, user_prompt, history, max_output_tokens, started
                    )
                raise AIProviderError("UNCONFIGURED", "Active provider is disabled for live calls.")
        except httpx.TimeoutException as exc:
            raise AIProviderError(
                "TIMEOUT", "The AI provider timed out before completing a response."
            ) from exc
        except httpx.HTTPError as exc:
            raise AIProviderError(
                "NETWORK_ERROR", "Unable to reach the configured AI provider."
            ) from exc

    async def _call_gemini(
        self,
        client: httpx.AsyncClient,
        system_prompt: str,
        user_prompt: str,
        history: list[tuple[str, str]],
        max_output_tokens: int,
        started: float,
    ) -> AIProviderResult:
        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        )
        contents = []
        for role, msg in history:
            gem_role = "user" if role == "USER" else "model"
            contents.append({"role": gem_role, "parts": [{"text": msg}]})
        contents.append({"role": "user", "parts": [{"text": user_prompt}]})

        resp = await client.post(
            url,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": self.api_key,
            },
            json={
                "systemInstruction": {"parts": [{"text": system_prompt}]},
                "contents": contents,
                "generationConfig": {
                    "temperature": 0.2,
                    "maxOutputTokens": max_output_tokens,
                },
            },
        )
        self._raise_for_upstream_status(resp)
        data = resp.json()
        candidates = data.get("candidates") or []
        parts = ((candidates[0].get("content") or {}).get("parts") or []) if candidates else []
        text = "".join(str(p.get("text", "")) for p in parts).strip()
        if not text:
            raise AIProviderError("EMPTY_RESPONSE", "AI provider returned an empty response.")
        usage = data.get("usageMetadata") or {}
        elapsed = int((time.perf_counter() - started) * 1000)
        return AIProviderResult(
            content=text,
            provider="gemini",
            model=self.model,
            input_tokens=int(usage.get("promptTokenCount") or 0),
            output_tokens=int(usage.get("candidatesTokenCount") or 0),
            latency_ms=elapsed,
            is_live_provider=True,
        )

    async def _call_openai(
        self,
        client: httpx.AsyncClient,
        system_prompt: str,
        user_prompt: str,
        history: list[tuple[str, str]],
        max_output_tokens: int,
        started: float,
    ) -> AIProviderResult:
        messages = [{"role": "system", "content": system_prompt}]
        for role, msg in history:
            messages.append({"role": "user" if role == "USER" else "assistant", "content": msg})
        messages.append({"role": "user", "content": user_prompt})

        resp = await client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.api_key}",
            },
            json={
                "model": self.model,
                "messages": messages,
                "temperature": 0.2,
                "max_tokens": max_output_tokens,
            },
        )
        self._raise_for_upstream_status(resp)
        data = resp.json()
        choices = data.get("choices") or []
        text = str((choices[0].get("message") or {}).get("content") or "") if choices else ""
        text = text.strip()
        if not text:
            raise AIProviderError("EMPTY_RESPONSE", "AI provider returned an empty response.")
        usage = data.get("usage") or {}
        elapsed = int((time.perf_counter() - started) * 1000)
        return AIProviderResult(
            content=text,
            provider="openai",
            model=self.model,
            input_tokens=int(usage.get("prompt_tokens") or 0),
            output_tokens=int(usage.get("completion_tokens") or 0),
            latency_ms=elapsed,
            is_live_provider=True,
        )

    @staticmethod
    def _raise_for_upstream_status(resp: httpx.Response) -> None:
        if resp.status_code == 429:
            raise AIProviderError(
                "RATE_LIMITED", "AI provider rate limit reached. Please retry shortly."
            )
        if resp.status_code in (401, 403):
            raise AIProviderError("AUTH_ERROR", "Configured AI provider credentials were rejected.")
        if resp.status_code >= 400:
            raise AIProviderError(
                "PROVIDER_ERROR", f"AI provider returned HTTP {resp.status_code}."
            )


def get_ai_provider_client(settings: Settings | None = None) -> AIProviderClient:
    """FastAPI dependency returning active provider adapter from server environment settings."""
    cfg = settings or get_settings()
    return HTTPXAIProviderClient(
        provider=cfg.ai_provider,
        api_key=cfg.ai_api_key,
        model=cfg.ai_model,
    )
