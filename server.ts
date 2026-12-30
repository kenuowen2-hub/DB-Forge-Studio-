import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import {
  ADVISE_JSON_SCHEMA,
  ANALYZE_JSON_SCHEMA,
  ASSIST_JSON_SCHEMA,
  CRASH_AUDIT_JSON_SCHEMA,
  GENERATE_SCHEMA_JSON_SCHEMA,
} from './server/aiSchemas.ts';
import { DEFAULT_AI_MODEL } from './src/types/ai.ts';

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);
const ALLOWED_THINKING = new Set(['low', 'medium', 'high']);
const ALLOWED_DIALECTS = new Set(['postgres', 'mysql', 'mariadb', 'sqlite', 'mssql', 'oracle']);

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function resolveModel(raw: unknown): string {
  if (typeof raw === 'string' && ALLOWED_MODELS.has(raw)) return raw;
  return DEFAULT_AI_MODEL;
}

function resolveThinking(raw: unknown): 'low' | 'medium' | 'high' {
  if (typeof raw === 'string' && ALLOWED_THINKING.has(raw)) {
    return raw as 'low' | 'medium' | 'high';
  }
  return 'low';
}

function resolveDialect(raw: unknown): string {
  if (typeof raw === 'string' && ALLOWED_DIALECTS.has(raw)) return raw;
  return 'postgres';
}

function redactSensitiveMessage(message: string): string {
  let out = message
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[redacted-key]')
    .replace(/sk-[0-9A-Za-z\-_]{16,}/g, '[redacted-key]')
    .replace(/Bearer\s+[0-9A-Za-z\-._~+/=]+/gi, 'Bearer [redacted]')
    .replace(/key=[0-9A-Za-z\-_]{12,}/gi, 'key=[redacted]');
  const activeKey = process.env.GEMINI_API_KEY?.trim();
  if (activeKey && activeKey.length >= 6) {
    out = out.split(activeKey).join('[redacted-key]');
  }
  return out;
}

function parseStructuredJson<T>(rawText: string): T {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('AI returned malformed JSON that could not be parsed.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI returned an unexpected non-object structured response.');
  }
  const rec = parsed as Record<string, unknown>;
  const arrayKeys = [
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
  for (const key of arrayKeys) {
    if (key in rec && !Array.isArray(rec[key])) {
      rec[key] = [];
    }
  }
  return rec as T;
}

function summarizeSchemaForPrompt(schema: unknown, sampleRows?: unknown): string {
  const s = schema as {
    tables?: Array<{
      id: string;
      name: string;
      comment?: string;
      columns?: Array<{
        name: string;
        type: string;
        length?: string;
        primaryKey?: boolean;
        autoIncrement?: boolean;
        notNull?: boolean;
        unique?: boolean;
        defaultValue?: string;
        checkConstraint?: string;
      }>;
      indexes?: Array<{ name: string; columns: string[]; unique?: boolean }>;
    }>;
    foreignKeys?: Array<{
      name: string;
      sourceTableId: string;
      sourceColumn: string;
      targetTableId: string;
      targetColumn: string;
      cardinality: string;
      onDelete: string;
    }>;
    views?: Array<{ name: string; query: string }>;
    enums?: Array<{ name: string; values: string[] }>;
  };

  const tables = s?.tables ?? [];
  const tableNameById = new Map(tables.map((t) => [t.id, t.name]));

  const compact = {
    tables: tables.map((t) => ({
      name: t.name,
      comment: t.comment,
      columns: (t.columns ?? []).map((c) => ({
        name: c.name,
        type: c.length ? `${c.type}(${c.length})` : c.type,
        pk: Boolean(c.primaryKey),
        ai: Boolean(c.autoIncrement),
        nn: Boolean(c.notNull),
        uq: Boolean(c.unique),
        default: c.defaultValue,
        check: c.checkConstraint,
      })),
      indexes: (t.indexes ?? []).map((i) => ({
        name: i.name,
        columns: i.columns,
        unique: Boolean(i.unique),
      })),
    })),
    foreignKeys: (s?.foreignKeys ?? []).map((fk) => ({
      name: fk.name,
      from: `${tableNameById.get(fk.sourceTableId) ?? fk.sourceTableId}.${fk.sourceColumn}`,
      to: `${tableNameById.get(fk.targetTableId) ?? fk.targetTableId}.${fk.targetColumn}`,
      cardinality: fk.cardinality,
      onDelete: fk.onDelete,
    })),
    views: s?.views ?? [],
    enums: s?.enums ?? [],
    sampleRows: sampleRows ?? undefined,
  };

  const serialized = JSON.stringify(compact);
  return serialized.length > 40000 ? `${serialized.slice(0, 40000)}... [truncated]` : serialized;
}

async function runStructuredInteraction<T>(opts: {
  model: string;
  thinkingLevel: 'low' | 'medium' | 'high';
  systemInstruction: string;
  input: string;
  schema: Record<string, unknown>;
}): Promise<{ data: T; usage: { inputTokens?: number; outputTokens?: number; totalTokens?: number; durationMs: number; model: string } }> {
  const ai = getAiClient();
  if (!ai) {
    const err = new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable AI Architect.'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  const start = Date.now();
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: opts.model,
        input: opts.input,
        system_instruction: opts.systemInstruction,
        store: false,
        generation_config: {
          thinking_level: opts.thinkingLevel,
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: opts.schema,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        throw new Error('AI returned an empty structured response.');
      }

      const parsed = parseStructuredJson<T>(rawText);
      const usageMeta = (interaction as unknown as {
        usage?: { total_input_tokens?: number; total_output_tokens?: number; total_tokens?: number };
      }).usage;

      return {
        data: parsed,
        usage: {
          inputTokens: usageMeta?.total_input_tokens,
          outputTokens: usageMeta?.total_output_tokens,
          totalTokens: usageMeta?.total_tokens,
          durationMs: Date.now() - start,
          model: opts.model,
        },
      };
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      if (attempt === 0 && (status === 429 || status === 503 || status === 500)) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

function sendAiError(res: Response, err: unknown): void {
  const status = (err as { status?: number })?.status;
  const rawMsg = err instanceof Error ? err.message : 'Unexpected Gemini API error.';

  if (status === 403 || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')) {
    res.status(403).json({
      error: 'Gemini API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    res.status(429).json({
      error: 'Gemini API rate limit or quota reached. Try again shortly or switch to gemini-3.5-flash-lite.',
    });
    return;
  }
  if (status === 503) {
    res.status(503).json({ error: rawMsg });
    return;
  }
  res.status(status && status >= 400 && status < 600 ? status : 500).json({
    error: redactSensitiveMessage(rawMsg).slice(0, 400),
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.get('/api/ai/status', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      defaultModel: DEFAULT_AI_MODEL,
      models: [DEFAULT_AI_MODEL, 'gemini-helium'],
    });
  });

  app.post('/api/ai/generate-schema', async (req: Request, res: Response) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const dialect = resolveDialect(req.body?.dialect);
      const constraints =
        typeof req.body?.constraints === 'string' ? req.body.constraints.trim() : '';

      if (!prompt || prompt.length < 4) {
        res.status(400).json({ error: 'Please describe the database you want to generate.' });
        return;
      }
      if (prompt.length > 4000) {
        res.status(400).json({ error: 'Prompt is too long (max 4,000 characters).' });
        return;
      }

      const result = await runStructuredInteraction({
        model: resolveModel(req.body?.model),
        thinkingLevel: resolveThinking(req.body?.thinkingLevel),
        schema: GENERATE_SCHEMA_JSON_SCHEMA,
        systemInstruction: `You are a principal database architect inside DBForge Studio. Design clean, normalized, production-ready relational schemas using canonical abstract types (INT, BIGINT, DECIMAL, VARCHAR, TEXT, BOOLEAN, DATE, DATETIME, TIMESTAMP, UUID, JSON, BLOB). Include snake_case names, primary keys on every table, foreign keys linking child tables to parent primary keys, useful composite/FK indexes, 1-3 realistic SQL views (query body only, no CREATE VIEW prefix), 2-4 useful starter SELECT/JOIN queries, and 2-4 realistic sample rows per table formatted as column/value string pairs.`,
        input: `Target SQL dialect: ${dialect}\nDomain request: ${prompt}${constraints ? `\nConstraints & requirements: ${constraints}` : ''}`,
      });

      res.json(result);
    } catch (err) {
      sendAiError(res, err);
    }
  });

  app.post('/api/ai/analyze', async (req: Request, res: Response) => {
    try {
      const dialect = resolveDialect(req.body?.dialect);
      const focusPrompt =
        typeof req.body?.focusPrompt === 'string' ? req.body.focusPrompt.trim() : '';
      const schemaSummary = summarizeSchemaForPrompt(req.body?.schema, req.body?.sampleRows);

      const result = await runStructuredInteraction({
        model: resolveModel(req.body?.model),
        thinkingLevel: resolveThinking(req.body?.thinkingLevel),
        schema: ANALYZE_JSON_SCHEMA,
        systemInstruction: `You are a database QA auditor inside DBForge Studio. Carefully inspect the provided canonical schema JSON and sample rows for missing primary keys, broken/missing foreign keys, circular dependencies, weak column types (e.g. floats for money, short varchars for emails), missing indexes on FK/filter columns, and sample row data integrity issues. Provide concrete deterministic patch operations using exact table and column names from the schema. Never propose DROP TABLE/DROP COLUMN unless truly required, and mark any drop/delete op with destructive: true.`,
        input: `Target dialect: ${dialect}${focusPrompt ? `\nFocus: ${focusPrompt}` : ''}\nActive schema & sample rows:\n${schemaSummary}`,
      });

      res.json(result);
    } catch (err) {
      sendAiError(res, err);
    }
  });

  app.post('/api/ai/advise', async (req: Request, res: Response) => {
    try {
      const dialect = resolveDialect(req.body?.dialect);
      const focusPrompt =
        typeof req.body?.focusPrompt === 'string' ? req.body.focusPrompt.trim() : '';
      const schemaSummary = summarizeSchemaForPrompt(req.body?.schema);

      const result = await runStructuredInteraction({
        model: resolveModel(req.body?.model),
        thinkingLevel: resolveThinking(req.body?.thinkingLevel),
        schema: ADVISE_JSON_SCHEMA,
        systemInstruction: `You are a senior database reliability & architecture advisor inside DBForge Studio. Recommend high-value improvements that make the schema production-hardened and complete: audit timestamps (created_at, updated_at), soft deletes (deleted_at), missing domain tables, unique composite keys, check constraints, FK indexes, and reconciliation/reporting SQL views. Every suggestion must include deterministic, safe patch operations (addTable, addColumn, modifyColumn, addForeignKey, addIndex, addView) referencing exact existing table/column names.`,
        input: `Target dialect: ${dialect}${focusPrompt ? `\nGoal/focus: ${focusPrompt}` : ''}\nActive schema:\n${schemaSummary}`,
      });

      res.json(result);
    } catch (err) {
      sendAiError(res, err);
    }
  });

  app.post('/api/ai/assist', async (req: Request, res: Response) => {
    try {
      const task = typeof req.body?.task === 'string' ? req.body.task : 'nl-to-sql';
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      const currentSql = typeof req.body?.currentSql === 'string' ? req.body.currentSql : '';
      const sqlError = typeof req.body?.sqlError === 'string' ? req.body.sqlError : '';
      const codeTarget = typeof req.body?.codeTarget === 'string' ? req.body.codeTarget.slice(0, 60) : 'typescript-node';
      const dialect = resolveDialect(req.body?.dialect);
      const schemaSummary = summarizeSchemaForPrompt(req.body?.schema);

      if (!prompt && !currentSql) {
        res.status(400).json({ error: 'Provide a prompt or SQL query for the assistant.' });
        return;
      }

      const taskInstructions: Record<string, string> = {
        'nl-to-sql': `Write accurate ${dialect} SQL strictly referencing the active schema's exact table and column names. Also include an addQuery patch so the user can open it straight in the SQL Editor.`,
        'fix-sql': `Diagnose and fix the provided SQL query against the active schema and dialect (${dialect}). Explain each fix concisely in notes and include an addQuery patch with the corrected query.`,
        'build-view': `Build a clean, reusable SQL reporting view (SELECT query body only in view patch, full CREATE VIEW statement in code) strictly referencing the active schema. Include viewName and an addView patch.`,
        'generate-code': `Generate clean, idiomatic, production-ready ${codeTarget} backend code (parameterized queries / typed models) strictly referencing the active schema tables and columns. Never concatenate untrusted user input into SQL.`,
      };

      const rawConv = Array.isArray(req.body?.conversation) ? req.body.conversation : [];
      const conversationLines = rawConv
        .slice(-8)
        .filter(
          (t: unknown): t is { role: string; text: string; code?: string } =>
            Boolean(t) &&
            typeof t === 'object' &&
            ((t as { role?: unknown }).role === 'user' || (t as { role?: unknown }).role === 'assistant') &&
            typeof (t as { text?: unknown }).text === 'string'
        )
        .map((t: { role: string; text: string; code?: string }) => {
          const textSnippet = t.text.trim().slice(0, 600);
          const codeSnippet = typeof t.code === 'string' && t.code.trim() ? `\nCode:\n${t.code.trim().slice(0, 1200)}` : '';
          return `${t.role === 'user' ? 'User' : 'Assistant'}: ${textSnippet}${codeSnippet}`;
        });
      const conversationBlock =
        conversationLines.length > 0 ? `\nRecent conversation context:\n${conversationLines.join('\n---\n')}` : '';

      const result = await runStructuredInteraction({
        model: resolveModel(req.body?.model),
        thinkingLevel: resolveThinking(req.body?.thinkingLevel),
        schema: ASSIST_JSON_SCHEMA,
        systemInstruction: `You are an expert SQL & backend engineer inside DBForge Studio. ${taskInstructions[task] || taskInstructions['nl-to-sql']} If the user references an earlier reply (e.g. "add an index on that", "convert to MySQL", "also filter active rows"), use the recent conversation context. Never invent nonexistent columns or tables. When suggesting safe schema changes (addIndex, addColumn, addView, addQuery), return deterministic patches.`,
        input: `Dialect: ${dialect}\nTask: ${task}${codeTarget ? `\nCode target: ${codeTarget}` : ''}${conversationBlock}\nLatest request: ${prompt}${currentSql ? `\nExisting SQL:\n${currentSql}` : ''}${sqlError ? `\nError message:\n${sqlError}` : ''}\nActive schema:\n${schemaSummary}`,
      });

      res.json(result);
    } catch (err) {
      sendAiError(res, err);
    }
  });

  app.post('/api/ai/crash-test', async (req: Request, res: Response) => {
    try {
      const dialect = resolveDialect(req.body?.dialect);
      const localReportSummary =
        typeof req.body?.localReportSummary === 'string' ? req.body.localReportSummary.slice(0, 2000) : '';
      const rawFailed = Array.isArray(req.body?.failedChecks) ? req.body.failedChecks.slice(0, 40) : [];
      const rawQueries = Array.isArray(req.body?.queries) ? req.body.queries.slice(0, 25) : [];
      const rawViews = Array.isArray(req.body?.views) ? req.body.views.slice(0, 25) : [];
      const schemaSummary = summarizeSchemaForPrompt(req.body?.schema);

      const result = await runStructuredInteraction({
        model: resolveModel(req.body?.model),
        thinkingLevel: resolveThinking(req.body?.thinkingLevel),
        schema: CRASH_AUDIT_JSON_SCHEMA,
        systemInstruction: `You are a database reliability and chaos engineer inside DBForge Studio. Analyze the schema, views, SQL queries, and deterministic crash test failures to decide whether this database system will crash in production or under load. Focus on concrete failure modes: broken foreign keys, type mismatches, missing indexes causing full table scans or deadlocks, divide-by-zero or unsafe SQL in views/queries, unguarded mutations, reserved keyword collisions, and constraint violations. Return safe deterministic patch operations referencing exact existing table/column names whenever a fix can be applied cleanly.`,
        input: `Target dialect: ${dialect}
Local crash test summary: ${localReportSummary || 'Not run'}
Failed/warning checks:
${JSON.stringify(rawFailed).slice(0, 6000)}
Views:
${JSON.stringify(rawViews).slice(0, 5000)}
Queries:
${JSON.stringify(rawQueries).slice(0, 5000)}
Active schema:
${schemaSummary}`,
      });

      res.json(result);
    } catch (err) {
      sendAiError(res, err);
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DBForge Studio server running on http://localhost:${PORT}`);
  });
}

void startServer();
