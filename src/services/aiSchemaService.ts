import {
  DEFAULT_AI_MODEL,
  type AiAdvisePayload,
  type AiAnalyzePayload,
  type AiApiResult,
  type AiAssistPayload,
  type AiAssistRequest,
  type AiCrashAuditPayload,
  type AiCrashAuditRequest,
  type AiGeneratedSchemaPayload,
  type AiGenerateRequest,
  type AiSchemaActionRequest,
  type AiStatusResponse,
} from '../types/ai';

export {
  applyAiPatches,
  deepClone,
  isDestructivePatch,
  mergeGeneratedSchema,
  normalizeAbstractType,
  normalizeAiColumn,
  normalizeRowsJson,
} from '../utils/aiPatches';

function normalizeAiData<T>(data: unknown): T {
  const obj =
    data && typeof data === 'object' && !Array.isArray(data)
      ? ({ ...(data as Record<string, unknown>) } as Record<string, unknown>)
      : ({} as Record<string, unknown>);

  const arrayFields = [
    'tables',
    'foreignKeys',
    'views',
    'starterQueries',
    'sampleRows',
    'issues',
    'suggestions',
    'findings',
    'notes',
    'patches',
  ];
  for (const field of arrayFields) {
    if (field in obj && !Array.isArray(obj[field])) {
      obj[field] = [];
    }
  }
  return obj as T;
}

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
  if (!payload || typeof payload !== 'object') {
    throw new Error('AI server returned an invalid response.');
  }
  const typed = payload as Partial<AiApiResult<T>>;
  return {
    data: normalizeAiData<T>(typed.data),
    usage: typed.usage ?? {
      durationMs: 0,
      model: DEFAULT_AI_MODEL,
    },
  };
}

export async function fetchAiStatus(): Promise<AiStatusResponse> {
  try {
    const response = await fetch('/api/ai/status');
    if (!response.ok) {
      return {
        configured: false,
        defaultModel: DEFAULT_AI_MODEL,
        models: [DEFAULT_AI_MODEL, 'gemini-helium'],
      };
    }
    const raw = (await response.json()) as Partial<AiStatusResponse>;
    return {
      configured: Boolean(raw?.configured),
      defaultModel: raw?.defaultModel ?? DEFAULT_AI_MODEL,
      models:
        Array.isArray(raw?.models) && raw.models.length > 0
          ? raw.models
          : [DEFAULT_AI_MODEL, 'gemini-helium'],
    };
  } catch {
    return {
      configured: false,
      defaultModel: DEFAULT_AI_MODEL,
      models: [DEFAULT_AI_MODEL, 'gemini-helium'],
    };
  }
}

export async function generateSchemaFromPrompt(
  request: AiGenerateRequest
): Promise<AiApiResult<AiGeneratedSchemaPayload>> {
  const res = await postAiJson<AiGeneratedSchemaPayload>('/api/ai/generate-schema', request);
  return {
    ...res,
    data: {
      ...res.data,
      projectTitle: res.data.projectTitle || 'Generated Database',
      summary: res.data.summary || '',
      tables: Array.isArray(res.data.tables) ? res.data.tables : [],
      foreignKeys: Array.isArray(res.data.foreignKeys) ? res.data.foreignKeys : [],
      views: Array.isArray(res.data.views) ? res.data.views : [],
      starterQueries: Array.isArray(res.data.starterQueries) ? res.data.starterQueries : [],
      sampleRows: Array.isArray(res.data.sampleRows) ? res.data.sampleRows : [],
    },
  };
}

export async function analyzeSchemaWithAi(
  request: AiSchemaActionRequest
): Promise<AiApiResult<AiAnalyzePayload>> {
  const res = await postAiJson<AiAnalyzePayload>('/api/ai/analyze', request);
  return {
    ...res,
    data: {
      ...res.data,
      summary: res.data.summary || '',
      healthScore: typeof res.data.healthScore === 'number' ? res.data.healthScore : 0,
      issues: Array.isArray(res.data.issues)
        ? res.data.issues.map((i) => ({
            ...i,
            patches: Array.isArray(i.patches) ? i.patches : [],
          }))
        : [],
    },
  };
}

export async function adviseSchemaWithAi(
  request: AiSchemaActionRequest
): Promise<AiApiResult<AiAdvisePayload>> {
  const res = await postAiJson<AiAdvisePayload>('/api/ai/advise', request);
  return {
    ...res,
    data: {
      ...res.data,
      summary: res.data.summary || '',
      completenessScore:
        typeof res.data.completenessScore === 'number' ? res.data.completenessScore : 0,
      suggestions: Array.isArray(res.data.suggestions)
        ? res.data.suggestions.map((s) => ({
            ...s,
            patches: Array.isArray(s.patches) ? s.patches : [],
          }))
        : [],
    },
  };
}

export async function runAiAssistant(
  request: AiAssistRequest
): Promise<AiApiResult<AiAssistPayload>> {
  const res = await postAiJson<AiAssistPayload>('/api/ai/assist', request);
  return {
    ...res,
    data: {
      ...res.data,
      title: res.data.title || 'AI Assistant Response',
      summary: res.data.summary || '',
      language: res.data.language || 'sql',
      code: res.data.code || '',
      notes: Array.isArray(res.data.notes) ? res.data.notes : [],
      patches: Array.isArray(res.data.patches) ? res.data.patches : undefined,
    },
  };
}

export async function runAiCrashAudit(
  request: AiCrashAuditRequest
): Promise<AiApiResult<AiCrashAuditPayload>> {
  const res = await postAiJson<AiCrashAuditPayload>('/api/ai/crash-test', request);
  return {
    ...res,
    data: {
      ...res.data,
      summary: res.data.summary || '',
      verdict: res.data.verdict || 'RISK',
      crashScore: typeof res.data.crashScore === 'number' ? res.data.crashScore : 0,
      findings: Array.isArray(res.data.findings)
        ? res.data.findings.map((f) => ({
            ...f,
            patches: Array.isArray(f.patches) ? f.patches : [],
          }))
        : [],
    },
  };
}

