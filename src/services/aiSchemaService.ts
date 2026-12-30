import type {
  AiAdvisePayload,
  AiAnalyzePayload,
  AiApiResult,
  AiAssistPayload,
  AiAssistRequest,
  AiCrashAuditPayload,
  AiCrashAuditRequest,
  AiGeneratedSchemaPayload,
  AiGenerateRequest,
  AiSchemaActionRequest,
  AiStatusResponse,
} from '../types/ai';

export {
  applyAiPatches,
  isDestructivePatch,
  mergeGeneratedSchema,
  normalizeAbstractType,
  normalizeAiColumn,
} from '../utils/aiPatches';

async function postAiJson<T>(url: string, body: unknown): Promise<AiApiResult<T>> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      (payload && typeof payload.error === 'string' && payload.error) ||
      `AI request failed (HTTP ${response.status}).`;
    throw new Error(message);
  }
  return payload as AiApiResult<T>;
}

export async function fetchAiStatus(): Promise<AiStatusResponse> {
  try {
    const response = await fetch('/api/ai/status');
    if (!response.ok) {
      return {
        configured: false,
        defaultModel: 'gemini-3.5-flash-lite',
        models: ['gemini-3.5-flash-lite', 'gemini-helium'],
      };
    }
    return (await response.json()) as AiStatusResponse;
  } catch {
    return {
      configured: false,
      defaultModel: 'gemini-3.5-flash-lite',
      models: ['gemini-3.5-flash-lite', 'gemini-helium'],
    };
  }
}

export function generateSchemaFromPrompt(
  request: AiGenerateRequest
): Promise<AiApiResult<AiGeneratedSchemaPayload>> {
  return postAiJson<AiGeneratedSchemaPayload>('/api/ai/generate-schema', request);
}

export function analyzeSchemaWithAi(
  request: AiSchemaActionRequest
): Promise<AiApiResult<AiAnalyzePayload>> {
  return postAiJson<AiAnalyzePayload>('/api/ai/analyze', request);
}

export function adviseSchemaWithAi(
  request: AiSchemaActionRequest
): Promise<AiApiResult<AiAdvisePayload>> {
  return postAiJson<AiAdvisePayload>('/api/ai/advise', request);
}

export function runAiAssistant(
  request: AiAssistRequest
): Promise<AiApiResult<AiAssistPayload>> {
  return postAiJson<AiAssistPayload>('/api/ai/assist', request);
}

export function runAiCrashAudit(
  request: AiCrashAuditRequest
): Promise<AiApiResult<AiCrashAuditPayload>> {
  return postAiJson<AiCrashAuditPayload>('/api/ai/crash-test', request);
}

