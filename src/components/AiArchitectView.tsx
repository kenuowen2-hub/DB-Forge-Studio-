import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Wand2,
  ShieldAlert,
  Compass,
  Code2,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  History,
  RotateCcw,
  Copy,
  Play,
  Eye,
  Plus,
  Activity,
  FlaskConical,
  XCircle,
  Wrench,
  Gauge,
  Download,
} from 'lucide-react';
import type { CanonicalSchema, RowRecord, SqlDialect } from '../types/schema';
import {
  AI_MODEL_OPTIONS,
  AI_THINKING_OPTIONS,
  type AiAdvisePayload,
  type AiAnalyzePayload,
  type AiAssistPayload,
  type AiAssistTask,
  type AiChangeHistoryEntry,
  type AiCodeTarget,
  type AiCrashAuditPayload,
  type AiGeneratedSchemaPayload,
  type AiModelId,
  type AiPatchOperation,
  type AiThinkingLevel,
  type AiTokenUsage,
  type AiWorkspaceMode,
} from '../types/ai';
import {
  adviseSchemaWithAi,
  analyzeSchemaWithAi,
  generateSchemaFromPrompt,
  isDestructivePatch,
  runAiAssistant,
  runAiCrashAudit,
} from '../services/aiSchemaService';
import {
  runDatabaseCrashTest,
  type CrashCheckCategory,
  type CrashTestReport,
} from '../utils/dbCrashTest';
import {
  formatPerfReportMarkdown,
  runDatabasePerformanceAudit,
  type PerfAuditReport,
  type PerfFindingCategory,
} from '../utils/perfAudit';
import { copyToClipboard, downloadTextFile } from '../utils/download';
import { SqlHighlight } from './SqlHighlight';

interface AiArchitectViewProps {
  schema: CanonicalSchema;
  sampleRows: Record<string, RowRecord[]>;
  dialect: SqlDialect;
  aiConfigured: boolean;
  model: AiModelId;
  onModelChange: (model: AiModelId) => void;
  thinkingLevel: AiThinkingLevel;
  onThinkingLevelChange: (level: AiThinkingLevel) => void;
  history: AiChangeHistoryEntry[];
  onPreviewGenerated: (payload: AiGeneratedSchemaPayload, usage: AiTokenUsage) => void;
  onApplyPatches: (
    mode: AiWorkspaceMode,
    summary: string,
    operations: AiPatchOperation[],
    model: AiModelId
  ) => void;
  onOpenSqlInEditor: (title: string, sql: string) => void;
  onRevertHistory: (entryId: string) => void;
  onNotify: (title: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onLog: (level: 'info' | 'success' | 'warning' | 'error', message: string, durationMs?: number) => void;
  queries?: Array<{ title: string; sql: string }>;
  modeRequest?: { mode: AiWorkspaceMode; nonce: number } | null;
}

const DOMAIN_PRESETS = [
  {
    label: 'School System',
    prompt:
      'Design a school database with students, teachers, classes, enrollments, attendance, exams, exam_results, and tuition fees.',
  },
  {
    label: 'E-Commerce',
    prompt:
      'Design an e-commerce database with customers, addresses, products, categories, orders, order_items, payments, and shipments.',
  },
  {
    label: 'SaaS Billing',
    prompt:
      'Design a multi-tenant SaaS billing database with organizations, users, plans, subscriptions, invoices, invoice_items, and usage_events.',
  },
  {
    label: 'Clinic EHR',
    prompt:
      'Design a medical clinic database with patients, doctors, appointments, clinical_notes, prescriptions, medications, and billing_claims.',
  },
];

const CODE_TARGETS: { id: AiCodeTarget; label: string }[] = [
  { id: 'typescript-node', label: 'TypeScript / Node' },
  { id: 'python-flask', label: 'Python / Flask' },
  { id: 'sqlalchemy', label: 'SQLAlchemy' },
  { id: 'prisma', label: 'Prisma Schema' },
];

function formatUsageToast(label: string, usage: AiTokenUsage): string {
  const tokens = usage.totalTokens ? ` · ${usage.totalTokens} tokens` : '';
  return `${label} (${usage.model} · ${(usage.durationMs / 1000).toFixed(1)}s${tokens})`;
}

export const AiArchitectView: React.FC<AiArchitectViewProps> = ({
  schema,
  sampleRows,
  dialect,
  aiConfigured,
  model,
  onModelChange,
  thinkingLevel,
  onThinkingLevelChange,
  history,
  onPreviewGenerated,
  onApplyPatches,
  onOpenSqlInEditor,
  onRevertHistory,
  onNotify,
  onLog,
  queries = [],
  modeRequest,
}) => {
  const [mode, setMode] = useState<AiWorkspaceMode>('generate');
  const [showHistory, setShowHistory] = useState(false);
  const [loading, setLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastUsage, setLastUsage] = useState<AiTokenUsage | null>(null);

  useEffect(() => {
    if (modeRequest?.mode) {
      setMode(modeRequest.mode);
      setErrorMsg(null);
    }
  }, [modeRequest?.mode, modeRequest?.nonce]);

  useEffect(() => {
    if (!loading) {
      setElapsedSec(0);
      return;
    }
    const start = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec((Date.now() - start) / 1000);
    }, 100);
    return () => window.clearInterval(id);
  }, [loading]);

  // Generate mode
  const [domainPrompt, setDomainPrompt] = useState('');
  const [constraints, setConstraints] = useState('');

  // Analyze mode
  const [auditFocus, setAuditFocus] = useState('');
  const [analyzeResult, setAnalyzeResult] = useState<AiAnalyzePayload | null>(null);
  const [appliedIssueIds, setAppliedIssueIds] = useState<Set<string>>(new Set());

  // Advise mode
  const [adviseFocus, setAdviseFocus] = useState('');
  const [adviseResult, setAdviseResult] = useState<AiAdvisePayload | null>(null);
  const [selectedSuggestionIds, setSelectedSuggestionIds] = useState<Set<string>>(new Set());

  // Assist mode
  const [assistTask, setAssistTask] = useState<AiAssistTask>('nl-to-sql');
  const [codeTarget, setCodeTarget] = useState<AiCodeTarget>('typescript-node');
  const [assistPrompt, setAssistPrompt] = useState('');
  const [assistSql, setAssistSql] = useState('');
  const [assistError, setAssistError] = useState('');
  const [assistResult, setAssistResult] = useState<AiAssistPayload | null>(null);

  // Crash Test mode
  const [crashStressMode, setCrashStressMode] = useState(true);
  const [crashReport, setCrashReport] = useState<CrashTestReport | null>(null);
  const [crashFilter, setCrashFilter] = useState<'all' | CrashCheckCategory>('all');
  const [appliedCrashIds, setAppliedCrashIds] = useState<Set<string>>(new Set());
  const [aiCrashAudit, setAiCrashAudit] = useState<AiCrashAuditPayload | null>(null);
  const [aiCrashBusy, setAiCrashBusy] = useState(false);

  // Performance Audit mode
  const [perfReport, setPerfReport] = useState<PerfAuditReport | null>(null);
  const [perfFilter, setPerfFilter] = useState<'all' | PerfFindingCategory>('all');
  const [appliedPerfIds, setAppliedPerfIds] = useState<Set<string>>(new Set());

  const safePendingFixes = useMemo(() => {
    if (!analyzeResult) return [];
    return analyzeResult.issues
      .filter((i) => !appliedIssueIds.has(i.id))
      .flatMap((i) => i.patches)
      .filter((p) => !isDestructivePatch(p));
  }, [analyzeResult, appliedIssueIds]);

  const handleGenerate = async () => {
    if (!domainPrompt.trim()) {
      setErrorMsg('Describe the database domain you want to create.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await generateSchemaFromPrompt({
        prompt: domainPrompt.trim(),
        dialect,
        constraints: constraints.trim() || undefined,
        model,
        thinkingLevel,
      });
      setLastUsage(res.usage);
      onLog('success', formatUsageToast('Generated schema draft', res.usage), res.usage.durationMs);
      onNotify(formatUsageToast('Schema draft ready', res.usage), 'success');
      onPreviewGenerated(res.data, res.usage);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Schema generation failed.';
      setErrorMsg(msg);
      onLog('error', `AI Generate failed: ${msg}`);
      onNotify(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAnalyze = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await analyzeSchemaWithAi({
        schema,
        sampleRows,
        dialect,
        focusPrompt: auditFocus.trim() || undefined,
        model,
        thinkingLevel,
      });
      setAnalyzeResult(res.data);
      setAppliedIssueIds(new Set());
      setLastUsage(res.usage);
      onLog(
        'success',
        formatUsageToast(`Audited schema (${res.data.issues.length} findings)`, res.usage),
        res.usage.durationMs
      );
      onNotify(
        formatUsageToast(`Audit complete: ${res.data.issues.length} issue(s)`, res.usage),
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Schema audit failed.';
      setErrorMsg(msg);
      onLog('error', `AI Audit failed: ${msg}`);
      onNotify(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAdvise = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await adviseSchemaWithAi({
        schema,
        sampleRows,
        dialect,
        focusPrompt: adviseFocus.trim() || undefined,
        model,
        thinkingLevel,
      });
      setAdviseResult(res.data);
      setSelectedSuggestionIds(
        new Set(res.data.suggestions.filter((s) => s.priority === 'high').map((s) => s.id))
      );
      setLastUsage(res.usage);
      onLog(
        'success',
        formatUsageToast(
          `Generated ${res.data.suggestions.length} stability suggestions`,
          res.usage
        ),
        res.usage.durationMs
      );
      onNotify(
        formatUsageToast(`${res.data.suggestions.length} suggestions ready`, res.usage),
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Advisor request failed.';
      setErrorMsg(msg);
      onLog('error', `AI Advisor failed: ${msg}`);
      onNotify(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAssist = async () => {
    if (!assistPrompt.trim() && !assistSql.trim()) {
      setErrorMsg('Enter a prompt or SQL query for the assistant.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await runAiAssistant({
        task: assistTask,
        prompt: assistPrompt.trim(),
        currentSql: assistSql.trim() || undefined,
        sqlError: assistError.trim() || undefined,
        codeTarget: assistTask === 'generate-code' ? codeTarget : undefined,
        schema,
        dialect,
        model,
        thinkingLevel,
      });
      setAssistResult(res.data);
      setLastUsage(res.usage);
      onLog('success', formatUsageToast(res.data.title, res.usage), res.usage.durationMs);
      onNotify(formatUsageToast('Assistant response ready', res.usage), 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant request failed.';
      setErrorMsg(msg);
      onLog('error', `AI Assistant failed: ${msg}`);
      onNotify(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleApplySelectedSuggestions = () => {
    if (!adviseResult) return;
    const chosen = adviseResult.suggestions.filter((s) => selectedSuggestionIds.has(s.id));
    if (chosen.length === 0) return;
    const ops = chosen.flatMap((s) => s.patches);
    onApplyPatches(
      'advise',
      `Applied ${chosen.length} stability suggestion(s)`,
      ops,
      model
    );
    setSelectedSuggestionIds(new Set());
  };

  const handleRunCrashTest = () => {
    setErrorMsg(null);
    try {
      const report = runDatabaseCrashTest({
        schema,
        dialect,
        sampleRows,
        queries,
        stressMode: crashStressMode,
        stressRowsPerTable: 25,
      });
      setCrashReport(report);
      setAppliedCrashIds(new Set());
      setCrashFilter('all');
      const tone =
        report.verdict === 'WILL_CRASH'
          ? 'error'
          : report.verdict === 'RISK'
            ? 'warning'
            : 'success';
      onLog(
        tone,
        `Crash Test (${report.verdict} · ${report.crashScore}/100): ${report.counts.passed} passed, ${report.counts.warnings} warning(s), ${report.counts.crashes} crash(es).`
      );
      onNotify(
        `Crash Test: ${report.verdict} (${report.crashScore}/100)`,
        tone
      );
      return report;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Crash test failed.';
      setErrorMsg(msg);
      onNotify(msg, 'error');
      return null;
    }
  };

  const handleRunAiCrashAudit = async () => {
    const baseReport = crashReport ?? handleRunCrashTest();
    if (!baseReport) return;
    if (!aiConfigured) {
      setErrorMsg(
        'AI Deep Crash Audit requires GEMINI_API_KEY in Settings > Secrets. The local deterministic Crash Test above already ran offline with full DDL, table, FK, view, query, and stress checks.'
      );
      return;
    }
    setAiCrashBusy(true);
    setErrorMsg(null);
    try {
      const res = await runAiCrashAudit({
        schema,
        dialect,
        views: schema.views.map((v) => ({ name: v.name, query: v.query })),
        queries,
        localReportSummary: baseReport.summary,
        failedChecks: baseReport.checks
          .filter((c) => c.status !== 'pass')
          .map((c) => ({
            category: c.category,
            target: c.target,
            message: c.message,
            detail: c.detail,
          })),
        model,
        thinkingLevel,
      });
      setAiCrashAudit(res.data);
      setLastUsage(res.usage);
      onLog(
        'success',
        formatUsageToast(`AI Deep Crash Audit (${res.data.verdict})`, res.usage),
        res.usage.durationMs
      );
      onNotify(formatUsageToast('AI Deep Crash Audit ready', res.usage), 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI Deep Crash Audit failed.';
      setErrorMsg(msg);
      onLog('error', `AI Crash Audit failed: ${msg}`);
      onNotify(msg, 'error');
    } finally {
      setAiCrashBusy(false);
    }
  };

  const handleRunPerfAudit = () => {
    setErrorMsg(null);
    const report = runDatabasePerformanceAudit({
      schema,
      dialect,
      sampleRows,
    });
    setPerfReport(report);
    setAppliedPerfIds(new Set());
    setPerfFilter('all');
    const tone =
      report.stats.missingPrimaryKeys > 0
        ? 'error'
        : report.stats.unindexedForeignKeys > 0 || report.stats.missingIndexes > 0
          ? 'warning'
          : 'success';
    onLog(
      tone,
      `Performance Audit (${report.score}/100 · Grade ${report.grade}): ${report.stats.missingPrimaryKeys} missing PK(s), ${report.stats.unindexedForeignKeys} unindexed FK(s), ${report.stats.missingIndexes} missing index(es).`
    );
    onNotify(`Performance Audit: ${report.score}/100 (Grade ${report.grade})`, tone);
  };

  const safePendingPerfFixes = useMemo(() => {
    if (!perfReport) return [];
    return perfReport.findings.filter(
      (f) => !appliedPerfIds.has(f.id) && !f.destructive && f.patches.length > 0
    );
  }, [perfReport, appliedPerfIds]);

  const modes: { id: AiWorkspaceMode; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'generate', label: 'Prompt-to-DB', icon: Wand2 },
    { id: 'analyze', label: 'Analyze & Fix', icon: ShieldAlert },
    { id: 'advise', label: 'Stability Advisor', icon: Compass },
    { id: 'assist', label: 'Query & Code', icon: Code2 },
    { id: 'crash-test', label: 'Crash Test', icon: Activity },
    { id: 'perf-audit', label: 'Perf Audit', icon: Gauge },
  ];

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-[#0B0E14]">
      {/* Header bar */}
      <div className="px-4 py-2.5 border-b border-[#252C3D] bg-[#11151E] flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-4 h-4 text-[#60A5FA]" />
          <h1 className="text-xs font-semibold text-[#E6EAF2]">AI Architect</h1>
          <span
            className={`text-[10.5px] font-mono ${
              aiConfigured ? 'text-[#10B981]' : 'text-[#F59E0B]'
            }`}
          >
            {aiConfigured ? 'Server API Ready' : 'Set GEMINI_API_KEY in Secrets'}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            aria-label="AI model"
            value={model}
            onChange={(e) => onModelChange(e.target.value as AiModelId)}
            className="h-7 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 font-mono text-[11px] text-[#E6EAF2] outline-none"
          >
            {AI_MODEL_OPTIONS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Reasoning depth"
            value={thinkingLevel}
            onChange={(e) => onThinkingLevelChange(e.target.value as AiThinkingLevel)}
            className="h-7 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 text-[11px] text-[#E6EAF2] outline-none"
          >
            {AI_THINKING_OPTIONS.map((t) => (
              <option key={t.id} value={t.id}>
                Depth: {t.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowHistory((s) => !s)}
            className={`h-7 inline-flex items-center gap-1.5 px-2.5 text-[11px] font-medium rounded border transition-colors ${
              showHistory
                ? 'bg-[#3B82F6]/15 border-[#3B82F6]/40 text-[#E6EAF2]'
                : 'bg-[#161B26] border-[#252C3D] text-[#C5CEE0] hover:text-[#E6EAF2]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History</span>
            <span className="font-mono text-[10px] text-[#94A0B8] tabular-nums">
              ({history.length})
            </span>
          </button>
        </div>
      </div>

      {/* Mode tabs */}
      <div className="px-4 border-b border-[#252C3D] bg-[#0F131C] flex items-center gap-1 shrink-0 overflow-x-auto">
        {modes.map((m) => {
          const Icon = m.icon;
          const active = mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setMode(m.id);
                setErrorMsg(null);
              }}
              className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#3B82F6] text-[#E6EAF2]'
                  : 'border-transparent text-[#94A0B8] hover:text-[#E6EAF2]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#60A5FA]' : 'text-[#68758E]'}`} />
              {m.label}
            </button>
          );
        })}

        {loading ? (
          <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-[10px] text-[#60A5FA] tabular-nums whitespace-nowrap pl-3">
            <Loader2 className="w-3 h-3 animate-spin" />
            {model} · {elapsedSec.toFixed(1)}s
          </span>
        ) : lastUsage ? (
          <span className="ml-auto font-mono text-[10px] text-[#68758E] tabular-nums whitespace-nowrap pl-3">
            Last: {(lastUsage.durationMs / 1000).toFixed(1)}s
            {lastUsage.totalTokens ? ` · ${lastUsage.totalTokens} tok` : ''}
          </span>
        ) : null}
      </div>

      {/* Body + optional History drawer */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5">
          <div className="max-w-4xl mx-auto flex flex-col gap-4">
            {errorMsg && (
              <div className="p-3 rounded-md bg-[#EF4444]/10 border border-[#EF4444]/35 text-xs text-[#FECACA] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Mode 1: Prompt-to-DB */}
            {mode === 'generate' && (
              <div className="flex flex-col gap-4">
                <div className="p-4 rounded-lg bg-[#11151E] border border-[#252C3D] flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-semibold text-[#E6EAF2]">Generate Database From Prompt</h2>
                      <p className="text-xs text-[#94A0B8] mt-0.5">
                        Creates tables, columns, foreign keys, indexes, SQL views, starter queries, and sample rows with a preview/merge modal before editing your canvas.
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-[#60A5FA] uppercase shrink-0">
                      {dialect}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {DOMAIN_PRESETS.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setDomainPrompt(preset.prompt)}
                        className="px-2.5 py-1 text-[11px] font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6]/60 rounded transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    rows={4}
                    aria-label="Database domain prompt"
                    placeholder="e.g., I need a database for a school with students, classes, attendance, exams, and fees..."
                    value={domainPrompt}
                    onChange={(e) => setDomainPrompt(e.target.value)}
                    className="w-full bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded-md px-3 py-2 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none resize-y"
                  />

                  <input
                    type="text"
                    aria-label="Optional schema constraints"
                    placeholder="Optional constraints (e.g., UUID primary keys, soft deletes, multi-currency amounts...)"
                    value={constraints}
                    onChange={(e) => setConstraints(e.target.value)}
                    className="w-full bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded-md px-3 py-2 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-[#68758E]">
                      Active schema: {schema.tables.length} tables · {schema.foreignKeys.length} FKs
                    </span>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleGenerate()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      {loading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      {loading ? 'Generating Schema...' : 'Generate Schema'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Mode 2: Analyze & Fix */}
            {mode === 'analyze' && (
              <div className="flex flex-col gap-4">
                <div className="p-4 rounded-lg bg-[#11151E] border border-[#252C3D] flex flex-col gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#E6EAF2]">Analyze &amp; Fix Errors</h2>
                    <p className="text-xs text-[#94A0B8] mt-0.5">
                      Audits your active schema IR ({schema.tables.length} tables) and sample Data Grid rows for missing PKs/FKs, broken relations, weak types, missing indexes, and bad sample values.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label="Audit focus"
                      placeholder="Optional focus (e.g., check financial precision and FK indexing)..."
                      value={auditFocus}
                      onChange={(e) => setAuditFocus(e.target.value)}
                      className="flex-1 bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-1.5 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleAnalyze()}
                      className="shrink-0 inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 rounded transition-colors"
                    >
                      {loading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      )}
                      {loading ? 'Auditing...' : 'Run Audit'}
                    </button>
                  </div>
                </div>

                {analyzeResult && (
                  <div className="flex flex-col gap-3">
                    <div className="p-3.5 rounded-lg bg-[#11151E] border border-[#252C3D] flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3">
                        <div className="text-xl font-mono font-bold tabular-nums text-[#E6EAF2]">
                          {analyzeResult.healthScore}
                          <span className="text-xs text-[#68758E] font-normal">/100</span>
                        </div>
                        <p className="text-xs text-[#C5CEE0] max-w-xl">{analyzeResult.summary}</p>
                      </div>
                      {safePendingFixes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            onApplyPatches(
                              'analyze',
                              `Applied ${safePendingFixes.length} safe audit fix(es)`,
                              safePendingFixes,
                              model
                            );
                            setAppliedIssueIds(
                              new Set(
                                analyzeResult.issues
                                  .filter((i) => !i.patches.some(isDestructivePatch))
                                  .map((i) => i.id)
                              )
                            );
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-[#10B981] hover:bg-[#059669] rounded transition-colors"
                        >
                          Apply All Safe Fixes ({safePendingFixes.length})
                        </button>
                      )}
                    </div>

                    {analyzeResult.issues.map((issue) => {
                      const applied = appliedIssueIds.has(issue.id);
                      const hasDestructive = issue.patches.some(isDestructivePatch);
                      return (
                        <div
                          key={issue.id}
                          className="p-3.5 rounded-lg bg-[#11151E] border border-[#252C3D] flex flex-col gap-2"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2">
                                <span
                                  className={`font-mono text-[10px] uppercase font-semibold ${
                                    issue.severity === 'error'
                                      ? 'text-[#EF4444]'
                                      : issue.severity === 'warning'
                                        ? 'text-[#F59E0B]'
                                        : 'text-[#38BDF8]'
                                  }`}
                                >
                                  {issue.severity}
                                </span>
                                <span className="text-xs font-semibold text-[#E6EAF2]">
                                  {issue.title}
                                </span>
                                {issue.targetTable && (
                                  <span className="font-mono text-[10.5px] text-[#68758E]">
                                    {issue.targetTable}
                                    {issue.targetColumn ? `.${issue.targetColumn}` : ''}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#94A0B8] mt-1">{issue.explanation}</p>
                            </div>

                            {issue.patches.length > 0 && (
                              <button
                                type="button"
                                disabled={applied}
                                onClick={() => {
                                  onApplyPatches('analyze', issue.title, issue.patches, model);
                                  if (!hasDestructive) {
                                    setAppliedIssueIds((prev) => new Set([...prev, issue.id]));
                                  }
                                }}
                                className={`shrink-0 px-3 py-1.5 text-[11px] font-semibold rounded transition-colors ${
                                  applied
                                    ? 'bg-[#10B981]/15 text-[#10B981] cursor-default'
                                    : hasDestructive
                                      ? 'bg-[#EF4444]/15 border border-[#EF4444]/40 text-[#FECACA] hover:bg-[#EF4444]/25'
                                      : 'bg-[#3B82F6] hover:bg-[#2563EB] text-white'
                                }`}
                              >
                                {applied ? 'Applied' : hasDestructive ? 'Review Fix' : 'Apply Fix'}
                              </button>
                            )}
                          </div>

                          {issue.patches.length > 0 && (
                            <div className="flex flex-col gap-1 pt-1 border-t border-[#252C3D]/70">
                              {issue.patches.map((p, idx) => (
                                <div
                                  key={idx}
                                  className="font-mono text-[10.5px] text-[#94A0B8] flex items-center gap-2"
                                >
                                  <span className="text-[#60A5FA]">{p.op}</span>
                                  <span className="truncate">{p.description}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Mode 3: Completeness & Stability Advisor */}
            {mode === 'advise' && (
              <div className="flex flex-col gap-4">
                <div className="p-4 rounded-lg bg-[#11151E] border border-[#252C3D] flex flex-col gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#E6EAF2]">
                      Completeness &amp; Stability Advisor
                    </h2>
                    <p className="text-xs text-[#94A0B8] mt-0.5">
                      Suggests missing tables, audit timestamps, soft deletes, composite unique keys, check constraints, and reconciliation views.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label="Stability advisor goal"
                      placeholder="Optional goal (e.g., SOC2 auditability, soft deletes, reporting views)..."
                      value={adviseFocus}
                      onChange={(e) => setAdviseFocus(e.target.value)}
                      className="flex-1 bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-1.5 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleAdvise()}
                      className="shrink-0 inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 rounded transition-colors"
                    >
                      {loading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Compass className="w-3.5 h-3.5" />
                      )}
                      {loading ? 'Analyzing...' : 'Get Suggestions'}
                    </button>
                  </div>
                </div>

                {adviseResult && (
                  <div className="flex flex-col gap-3">
                    <div className="p-3.5 rounded-lg bg-[#11151E] border border-[#252C3D] flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-3">
                        <div className="text-xl font-mono font-bold tabular-nums text-[#E6EAF2]">
                          {adviseResult.completenessScore}
                          <span className="text-xs text-[#68758E] font-normal">/100</span>
                        </div>
                        <p className="text-xs text-[#C5CEE0] max-w-xl">{adviseResult.summary}</p>
                      </div>
                      <button
                        type="button"
                        disabled={selectedSuggestionIds.size === 0}
                        onClick={handleApplySelectedSuggestions}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 rounded transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Selected Suggestions ({selectedSuggestionIds.size})
                      </button>
                    </div>

                    {adviseResult.suggestions.map((s) => {
                      const checked = selectedSuggestionIds.has(s.id);
                      const checkboxId = `advise-suggestion-${s.id}`;
                      return (
                        <div
                          key={s.id}
                          className={`p-3.5 rounded-lg border flex items-start gap-3 transition-colors ${
                            checked
                              ? 'bg-[#1D2432] border-[#3B82F6]/50'
                              : 'bg-[#11151E] border-[#252C3D] hover:border-[#323B52]'
                          }`}
                        >
                          <input
                            id={checkboxId}
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedSuggestionIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(s.id)) next.delete(s.id);
                                else next.add(s.id);
                                return next;
                              })
                            }
                            className="mt-0.5 accent-[#3B82F6] cursor-pointer"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`font-mono text-[10px] uppercase font-semibold ${
                                  s.priority === 'high'
                                    ? 'text-[#F59E0B]'
                                    : s.priority === 'medium'
                                      ? 'text-[#38BDF8]'
                                      : 'text-[#94A0B8]'
                                }`}
                              >
                                {s.priority}
                              </span>
                              <label
                                htmlFor={checkboxId}
                                className="text-xs font-semibold text-[#E6EAF2] cursor-pointer"
                              >
                                {s.title}
                              </label>
                              <span className="font-mono text-[10px] text-[#68758E]">
                                {s.category}
                              </span>
                            </div>
                            <p className="text-xs text-[#94A0B8] mt-1">{s.rationale}</p>
                            <p className="text-[11px] text-[#10B981] mt-1">Impact: {s.impact}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Mode 4: Coding & Query Assistant */}
            {mode === 'assist' && (
              <div className="flex flex-col gap-4">
                <div className="p-4 rounded-lg bg-[#11151E] border border-[#252C3D] flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'nl-to-sql', label: 'NL → SQL' },
                          { id: 'fix-sql', label: 'Fix SQL Error' },
                          { id: 'build-view', label: 'Build SQL View' },
                          { id: 'generate-code', label: 'Backend Code' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setAssistTask(t.id)}
                          className={`px-2.5 py-1 text-[11.5px] font-medium rounded transition-colors ${
                            assistTask === t.id
                              ? 'bg-[#3B82F6]/20 text-[#E6EAF2] border border-[#3B82F6]/40'
                              : 'text-[#94A0B8] hover:text-[#E6EAF2] border border-transparent'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {assistTask === 'generate-code' && (
                      <select
                        aria-label="Backend code target"
                        value={codeTarget}
                        onChange={(e) => setCodeTarget(e.target.value as AiCodeTarget)}
                        className="h-7 bg-[#161B26] border border-[#252C3D] rounded px-2 text-[11px] text-[#E6EAF2] outline-none"
                      >
                        {CODE_TARGETS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <textarea
                    rows={3}
                    aria-label="Assistant prompt"
                    placeholder={
                      assistTask === 'nl-to-sql'
                        ? 'e.g., Top 10 customers by total transaction volume in the last 30 days'
                        : assistTask === 'fix-sql'
                          ? 'Describe what the query should return...'
                          : assistTask === 'build-view'
                            ? 'e.g., Monthly account reconciliation summary showing total credits, debits, and net balance'
                            : 'e.g., Generate a repository service with create, list, and lookup methods for accounts and transactions'
                    }
                    value={assistPrompt}
                    onChange={(e) => setAssistPrompt(e.target.value)}
                    className="w-full bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-2 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                  />

                  {assistTask === 'fix-sql' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <textarea
                        rows={3}
                        aria-label="Broken SQL query"
                        placeholder="Paste SQL query to fix..."
                        value={assistSql}
                        onChange={(e) => setAssistSql(e.target.value)}
                        className="w-full bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-2 font-mono text-[11.5px] text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                      />
                      <textarea
                        rows={3}
                        aria-label="SQL error message"
                        placeholder="Optional database error message..."
                        value={assistError}
                        onChange={(e) => setAssistError(e.target.value)}
                        className="w-full bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-2 font-mono text-[11.5px] text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                      />
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void handleAssist()}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 rounded transition-colors"
                    >
                      {loading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {loading ? 'Working...' : 'Run Assistant'}
                    </button>
                  </div>
                </div>

                {assistResult && (
                  <div className="rounded-lg bg-[#11151E] border border-[#252C3D] overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-[#252C3D] flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <div className="text-xs font-semibold text-[#E6EAF2]">
                          {assistResult.title}
                        </div>
                        <div className="text-[11px] text-[#94A0B8]">{assistResult.summary}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyToClipboard(assistResult.code);
                            onNotify(ok ? 'Copied to clipboard' : 'Copy failed', ok ? 'success' : 'error');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded"
                        >
                          <Copy className="w-3 h-3" />
                          Copy
                        </button>
                        {assistResult.language === 'sql' && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenSqlInEditor(
                                assistResult.queryTitle || assistResult.title,
                                assistResult.code
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Open in SQL Editor
                          </button>
                        )}
                        {assistResult.patches &&
                          assistResult.patches.some((p) => p.op === 'addView') && (
                            <button
                              type="button"
                              onClick={() =>
                                onApplyPatches(
                                  'assist',
                                  `Added SQL view from "${assistResult.title}"`,
                                  assistResult.patches!.filter((p) => p.op === 'addView'),
                                  model
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#10B981] bg-[#10B981]/15 border border-[#10B981]/30 rounded hover:bg-[#10B981]/25"
                            >
                              <Eye className="w-3 h-3" />
                              Add View
                            </button>
                          )}
                      </div>
                    </div>

                    <div className="p-3 bg-[#0B0E14] overflow-x-auto max-h-[360px]">
                      <SqlHighlight
                        code={assistResult.code}
                        language={assistResult.language === 'sql' ? 'sql' : 'code'}
                        showLineNumbers
                      />
                    </div>

                    {assistResult.notes.length > 0 && (
                      <div className="px-4 py-2.5 border-t border-[#252C3D] flex flex-col gap-1">
                        {assistResult.notes.map((n, i) => (
                          <div key={i} className="text-[11px] text-[#94A0B8] flex items-start gap-1.5">
                            <CheckCircle2 className="w-3 h-3 text-[#60A5FA] shrink-0 mt-0.5" />
                            <span>{n}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {mode === 'crash-test' && (
              <div className="flex flex-col gap-4">
                {/* Runner card */}
                <div className="rounded-lg bg-[#11151E] border border-[#252C3D] p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <h2 className="text-sm font-semibold text-[#E6EAF2] flex items-center gap-2">
                        <Activity className="w-4 h-4 text-[#60A5FA]" />
                        Database Crash & Stress Test
                      </h2>
                      <p className="text-xs text-[#94A0B8] mt-1">
                        Tests {dialect.toUpperCase()} DDL syntax, {schema.tables.length} tables & constraints,{' '}
                        {schema.foreignKeys.length} foreign keys, {schema.views.length} SQL views, and{' '}
                        {queries.length || 1} query check(s) in an isolated sandbox. Works offline without an API key.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 flex-wrap pt-1 border-t border-[#252C3D]">
                    <label className="flex items-center gap-2 text-xs text-[#C5CEE0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={crashStressMode}
                        onChange={(e) => setCrashStressMode(e.target.checked)}
                        className="accent-[#3B82F6]"
                      />
                      <FlaskConical className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Stress Seed (+25 Faker.js sandbox rows/table)</span>
                    </label>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={aiCrashBusy}
                        onClick={() => void handleRunAiCrashAudit()}
                        title={
                          aiConfigured
                            ? 'Run AI Deep Crash Audit using Gemini'
                            : 'Requires GEMINI_API_KEY in Settings > Secrets'
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-[#3B82F6]/45 bg-[#1D2940]/70 hover:bg-[#1D2940] text-[#93C5FD] disabled:opacity-50 transition-colors"
                      >
                        {aiCrashBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        {aiCrashBusy ? 'Auditing...' : 'AI Deep Crash Audit'}
                      </button>

                      <button
                        type="button"
                        onClick={handleRunCrashTest}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Run Crash Test
                      </button>
                    </div>
                  </div>
                </div>

                {/* Local Crash Test Report */}
                {crashReport && (
                  <>
                    {/* KPI Summary Strip */}
                    <div className="rounded-lg bg-[#11151E] border border-[#252C3D] p-4 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-3">
                          <div
                            className={`text-3xl font-mono font-bold tabular-nums ${
                              crashReport.verdict === 'SAFE'
                                ? 'text-[#10B981]'
                                : crashReport.verdict === 'RISK'
                                  ? 'text-[#F59E0B]'
                                  : 'text-[#EF4444]'
                            }`}
                          >
                            {crashReport.crashScore}
                            <span className="text-sm font-normal text-[#68758E]">/100</span>
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span
                                data-testid="crash-verdict-badge"
                                className={`px-2 py-0.5 rounded font-mono text-[10.5px] font-bold tracking-wide border ${
                                  crashReport.verdict === 'SAFE'
                                    ? 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35'
                                    : crashReport.verdict === 'RISK'
                                      ? 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
                                      : 'bg-[#EF4444]/15 text-[#F87171] border-[#EF4444]/35'
                                }`}
                              >
                                {crashReport.verdict === 'WILL_CRASH'
                                  ? 'WILL CRASH'
                                  : crashReport.verdict}
                              </span>
                              <span className="text-[11px] text-[#68758E] font-mono">
                                {crashReport.dialect.toUpperCase()}
                              </span>
                            </div>
                            <p className="text-xs text-[#C5CEE0] mt-1">{crashReport.summary}</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-2 text-center font-mono">
                          <div className="px-3 py-1.5 rounded bg-[#0B0E14] border border-[#252C3D]">
                            <div className="text-sm font-semibold text-[#10B981] tabular-nums">
                              {crashReport.counts.passed}
                            </div>
                            <div className="text-[9.5px] text-[#68758E] uppercase">Passed</div>
                          </div>
                          <div className="px-3 py-1.5 rounded bg-[#0B0E14] border border-[#252C3D]">
                            <div className="text-sm font-semibold text-[#F59E0B] tabular-nums">
                              {crashReport.counts.warnings}
                            </div>
                            <div className="text-[9.5px] text-[#68758E] uppercase">Warnings</div>
                          </div>
                          <div className="px-3 py-1.5 rounded bg-[#0B0E14] border border-[#252C3D]">
                            <div className="text-sm font-semibold text-[#EF4444] tabular-nums">
                              {crashReport.counts.crashes}
                            </div>
                            <div className="text-[9.5px] text-[#68758E] uppercase">Crashes</div>
                          </div>
                          <div className="px-3 py-1.5 rounded bg-[#0B0E14] border border-[#252C3D]">
                            <div className="text-sm font-semibold text-[#60A5FA] tabular-nums">
                              {crashReport.sandboxRowCount}
                            </div>
                            <div className="text-[9.5px] text-[#68758E] uppercase">Rows</div>
                          </div>
                        </div>
                      </div>

                      {/* Category filter chips */}
                      <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-[#252C3D]">
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'ddl', label: 'DDL' },
                            { id: 'tables', label: 'Tables' },
                            { id: 'relations', label: 'FKs' },
                            { id: 'views', label: 'Views' },
                            { id: 'queries', label: 'Queries' },
                            { id: 'stress', label: 'Stress' },
                          ] as const
                        ).map((chip) => {
                          const count =
                            chip.id === 'all'
                              ? crashReport.checks.length
                              : crashReport.checks.filter((c) => c.category === chip.id).length;
                          const active = crashFilter === chip.id;
                          return (
                            <button
                              key={chip.id}
                              type="button"
                              onClick={() => setCrashFilter(chip.id)}
                              className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                                active
                                  ? 'bg-[#1D2940] border-[#3B82F6] text-[#E6EAF2]'
                                  : 'bg-[#0B0E14] border-[#252C3D] text-[#94A0B8] hover:text-[#E6EAF2]'
                              }`}
                            >
                              {chip.label}{' '}
                              <span className="font-mono text-[10px] opacity-75">{count}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Check Results List */}
                    <div className="flex flex-col gap-2">
                      {crashReport.checks
                        .filter((c) => crashFilter === 'all' || c.category === crashFilter)
                        .map((check) => {
                          const applied = appliedCrashIds.has(check.id);
                          return (
                            <div
                              key={check.id}
                              className={`rounded-lg border p-3 flex items-start justify-between gap-3 ${
                                check.status === 'crash'
                                  ? 'bg-[#EF4444]/8 border-[#EF4444]/35'
                                  : check.status === 'warn'
                                    ? 'bg-[#F59E0B]/8 border-[#F59E0B]/30'
                                    : 'bg-[#11151E] border-[#252C3D]'
                              }`}
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                {check.status === 'crash' ? (
                                  <XCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                                ) : check.status === 'warn' ? (
                                  <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                                ) : (
                                  <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-semibold text-[#E6EAF2]">
                                      {check.title}
                                    </span>
                                    <span className="font-mono text-[9.5px] uppercase px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#252C3D] text-[#94A0B8]">
                                      {check.category}
                                    </span>
                                    <span className="font-mono text-[10px] text-[#60A5FA]">
                                      {check.target}
                                    </span>
                                  </div>
                                  <p className="text-[11.5px] text-[#94A0B8] mt-0.5">
                                    {check.message}
                                  </p>
                                  {check.detail && (
                                    <p className="text-[11px] text-[#68758E] font-mono mt-0.5">
                                      {check.detail}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-mono text-[10px] text-[#68758E] tabular-nums">
                                  {check.durationMs}ms
                                </span>
                                {check.fixPatches && check.fixPatches.length > 0 && (
                                  <button
                                    type="button"
                                    disabled={applied}
                                    onClick={() => {
                                      onApplyPatches(
                                        'crash-test',
                                        `Fixed crash test issue: ${check.title}`,
                                        check.fixPatches!,
                                        model
                                      );
                                      setAppliedCrashIds((prev) => new Set(prev).add(check.id));
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#10B981]/35 bg-[#10B981]/15 text-[#34D399] hover:bg-[#10B981]/25 disabled:opacity-50"
                                  >
                                    <Wrench className="w-3 h-3" />
                                    {applied ? 'Applied' : 'Apply Fix'}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </>
                )}

                {/* AI Deep Crash Audit Results */}
                {aiCrashAudit && (
                  <div className="rounded-lg bg-[#11151E] border border-[#3B82F6]/35 p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#60A5FA]" />
                        <h3 className="text-xs font-semibold text-[#E6EAF2]">
                          AI Deep Crash Audit ({aiCrashAudit.verdict} · {aiCrashAudit.crashScore}/100)
                        </h3>
                      </div>
                    </div>
                    <p className="text-xs text-[#C5CEE0]">{aiCrashAudit.summary}</p>
                    <div className="flex flex-col gap-2">
                      {aiCrashAudit.findings.map((f) => (
                        <div
                          key={f.id}
                          className="rounded border border-[#252C3D] bg-[#0B0E14] p-3 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`font-mono text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                  f.severity === 'crash'
                                    ? 'bg-[#EF4444]/15 text-[#F87171]'
                                    : f.severity === 'warning'
                                      ? 'bg-[#F59E0B]/15 text-[#FBBF24]'
                                      : 'bg-[#3B82F6]/15 text-[#93C5FD]'
                                }`}
                              >
                                {f.severity}
                              </span>
                              <span className="text-xs font-semibold text-[#E6EAF2]">{f.title}</span>
                              <span className="font-mono text-[10px] text-[#60A5FA]">{f.target}</span>
                            </div>
                            <p className="text-[11px] text-[#94A0B8] mt-1">{f.rootCause}</p>
                            <p className="text-[11px] text-[#A7F3D0] mt-0.5">{f.recommendation}</p>
                          </div>
                          {f.patches.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                onApplyPatches(
                                  'crash-test',
                                  `Applied AI audit fix: ${f.title}`,
                                  f.patches,
                                  model
                                )
                              }
                              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#10B981]/35 bg-[#10B981]/15 text-[#34D399] hover:bg-[#10B981]/25"
                            >
                              <Wrench className="w-3 h-3" />
                              Apply Fix
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {!crashReport && (
                  <div className="rounded-lg border border-dashed border-[#252C3D] bg-[#0F131C] p-10 text-center">
                    <Activity className="w-8 h-8 text-[#60A5FA]/70 mx-auto mb-2.5" />
                    <p className="text-sm font-medium text-[#E6EAF2]">
                      Ready to test if your database will crash
                    </p>
                    <p className="text-xs text-[#68758E] mt-1 max-w-md mx-auto">
                      Click <span className="text-[#E6EAF2] font-medium">Run Crash Test</span> to validate DDL compilation, PK/FK/CHECK constraints, SQL views, and all editor/saved queries against an isolated stress-seeded sandbox.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Mode 6: Performance Audit */}
            {mode === 'perf-audit' && (
              <div className="flex flex-col gap-4">
                <div className="rounded-lg bg-[#11151E] border border-[#252C3D] p-4 flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                      <h2 className="text-sm font-semibold text-[#E6EAF2] flex items-center gap-2">
                        <Gauge className="w-4 h-4 text-[#60A5FA]" />
                        Database Performance Audit
                      </h2>
                      <p className="text-xs text-[#94A0B8] mt-1">
                        Scans {schema.tables.length} tables, {schema.foreignKeys.length} foreign keys, and{' '}
                        {schema.tables.reduce((sum, t) => sum + t.indexes.length, 0)} indexes for missing primary keys, unindexed foreign keys, missing lookup/sort indexes, and redundant indexes ({dialect.toUpperCase()}). Runs offline with one-click fixes.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-[#252C3D]">
                    <div className="flex items-center gap-2">
                      {perfReport && (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              const md = formatPerfReportMarkdown(perfReport);
                              const ok = await copyToClipboard(md);
                              onNotify(
                                ok ? 'Copied audit report as Markdown' : 'Copy failed',
                                ok ? 'success' : 'error'
                              );
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded transition-colors"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Copy Markdown
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              downloadTextFile(
                                `performance-audit-${perfReport.dialect}.md`,
                                formatPerfReportMarkdown(perfReport),
                                'text/markdown;charset=utf-8'
                              );
                              onNotify('Downloaded performance audit report', 'success');
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Export Report
                          </button>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {safePendingPerfFixes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const ops = safePendingPerfFixes.flatMap((f) => f.patches);
                            onApplyPatches(
                              'perf-audit',
                              `Applied ${safePendingPerfFixes.length} performance fix(es)`,
                              ops,
                              model
                            );
                            setAppliedPerfIds((prev) => {
                              const next = new Set(prev);
                              for (const f of safePendingPerfFixes) next.add(f.id);
                              return next;
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#10B981] hover:bg-[#059669] rounded transition-colors"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          Apply All Safe Fixes ({safePendingPerfFixes.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleRunPerfAudit}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        {perfReport ? 'Re-Run Audit' : 'Run Performance Audit'}
                      </button>
                    </div>
                  </div>
                </div>

                {perfReport && (
                  <>
                    {/* Score + Stats Strip */}
                    <div className="rounded-lg bg-[#11151E] border border-[#252C3D] p-4 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-3">
                          <div
                            className={`text-3xl font-mono font-bold tabular-nums ${
                              perfReport.score >= 85
                                ? 'text-[#10B981]'
                                : perfReport.score >= 60
                                  ? 'text-[#F59E0B]'
                                  : 'text-[#EF4444]'
                            }`}
                          >
                            {perfReport.score}
                            <span className="text-sm font-normal text-[#68758E]">/100</span>
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span
                                data-testid="perf-grade-badge"
                                className={`px-2 py-0.5 rounded font-mono text-[10.5px] font-bold tracking-wide border ${
                                  perfReport.grade === 'A'
                                    ? 'bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35'
                                    : perfReport.grade === 'B' || perfReport.grade === 'C'
                                      ? 'bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35'
                                      : 'bg-[#EF4444]/15 text-[#F87171] border-[#EF4444]/35'
                                }`}
                              >
                                GRADE {perfReport.grade}
                              </span>
                              <span className="text-[11px] text-[#68758E] font-mono">
                                {perfReport.dialect.toUpperCase()}
                              </span>
                            </div>
                            <p className="text-xs text-[#C5CEE0] mt-1">{perfReport.summary}</p>
                          </div>
                        </div>

                        <div className="grid grid-cols-4 gap-2 text-center font-mono">
                          <div className="px-3 py-1.5 rounded bg-[#0B0E14] border border-[#252C3D]">
                            <div
                              className={`text-sm font-semibold tabular-nums ${
                                perfReport.stats.missingPrimaryKeys > 0
                                  ? 'text-[#EF4444]'
                                  : 'text-[#10B981]'
                              }`}
                            >
                              {perfReport.stats.missingPrimaryKeys}
                            </div>
                            <div className="text-[9.5px] text-[#68758E] uppercase">Missing PK</div>
                          </div>
                          <div className="px-3 py-1.5 rounded bg-[#0B0E14] border border-[#252C3D]">
                            <div
                              className={`text-sm font-semibold tabular-nums ${
                                perfReport.stats.unindexedForeignKeys > 0
                                  ? 'text-[#F59E0B]'
                                  : 'text-[#10B981]'
                              }`}
                            >
                              {perfReport.stats.unindexedForeignKeys}
                            </div>
                            <div className="text-[9.5px] text-[#68758E] uppercase">Unidx FK</div>
                          </div>
                          <div className="px-3 py-1.5 rounded bg-[#0B0E14] border border-[#252C3D]">
                            <div className="text-sm font-semibold text-[#60A5FA] tabular-nums">
                              {perfReport.stats.missingIndexes}
                            </div>
                            <div className="text-[9.5px] text-[#68758E] uppercase">Missing Idx</div>
                          </div>
                          <div className="px-3 py-1.5 rounded bg-[#0B0E14] border border-[#252C3D]">
                            <div className="text-sm font-semibold text-[#94A0B8] tabular-nums">
                              {perfReport.stats.redundantIndexes}
                            </div>
                            <div className="text-[9.5px] text-[#68758E] uppercase">Redundant</div>
                          </div>
                        </div>
                      </div>

                      {/* Category filter chips */}
                      <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-[#252C3D]">
                        {(
                          [
                            { id: 'all', label: 'All' },
                            { id: 'missing-pk', label: 'Missing PK' },
                            { id: 'unindexed-fk', label: 'Unindexed FK' },
                            { id: 'missing-index', label: 'Missing Index' },
                            { id: 'redundant-index', label: 'Redundant' },
                          ] as const
                        ).map((chip) => {
                          const count =
                            chip.id === 'all'
                              ? perfReport.findings.length
                              : perfReport.findings.filter((f) => f.category === chip.id).length;
                          const active = perfFilter === chip.id;
                          return (
                            <button
                              key={chip.id}
                              type="button"
                              onClick={() => setPerfFilter(chip.id)}
                              className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
                                active
                                  ? 'bg-[#1D2940] border-[#3B82F6] text-[#E6EAF2]'
                                  : 'bg-[#0B0E14] border-[#252C3D] text-[#94A0B8] hover:text-[#E6EAF2]'
                              }`}
                            >
                              {chip.label}{' '}
                              <span className="font-mono text-[10px] opacity-75">{count}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Findings List */}
                    {perfReport.findings.filter(
                      (f) => perfFilter === 'all' || f.category === perfFilter
                    ).length === 0 ? (
                      <div className="rounded-lg border border-[#10B981]/30 bg-[#10B981]/8 p-6 text-center">
                        <CheckCircle2 className="w-6 h-6 text-[#10B981] mx-auto mb-1.5" />
                        <p className="text-xs font-semibold text-[#E6EAF2]">
                          No performance issues in this category
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {perfReport.findings
                          .filter((f) => perfFilter === 'all' || f.category === perfFilter)
                          .map((f) => {
                            const applied = appliedPerfIds.has(f.id);
                            return (
                              <div
                                key={f.id}
                                className={`rounded-lg border p-3.5 flex flex-col gap-2.5 ${
                                  f.severity === 'critical'
                                    ? 'bg-[#EF4444]/8 border-[#EF4444]/35'
                                    : f.severity === 'high'
                                      ? 'bg-[#F59E0B]/8 border-[#F59E0B]/30'
                                      : 'bg-[#11151E] border-[#252C3D]'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span
                                        className={`font-mono text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                          f.severity === 'critical'
                                            ? 'bg-[#EF4444]/20 text-[#FCA5A5]'
                                            : f.severity === 'high'
                                              ? 'bg-[#F59E0B]/20 text-[#FCD34D]'
                                              : f.severity === 'medium'
                                                ? 'bg-[#3B82F6]/20 text-[#93C5FD]'
                                                : 'bg-[#252C3D] text-[#C5CEE0]'
                                        }`}
                                      >
                                        {f.severity}
                                      </span>
                                      <span className="text-xs font-semibold text-[#E6EAF2]">
                                        {f.title}
                                      </span>
                                      <span className="font-mono text-[10px] text-[#60A5FA]">
                                        {f.tableName}({f.columns.join(', ')})
                                      </span>
                                    </div>
                                    <p className="text-[11.5px] text-[#C5CEE0] mt-1">
                                      {f.explanation}
                                    </p>
                                    <p className="text-[11px] text-[#94A0B8] mt-0.5">
                                      <span className="text-[#F59E0B] font-medium">Impact:</span>{' '}
                                      {f.impact}
                                    </p>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {f.patches.length > 0 && !f.destructive ? (
                                      <button
                                        type="button"
                                        disabled={applied}
                                        onClick={() => {
                                          onApplyPatches(
                                            'perf-audit',
                                            f.title,
                                            f.patches,
                                            model
                                          );
                                          setAppliedPerfIds((prev) => new Set(prev).add(f.id));
                                        }}
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors ${
                                          applied
                                            ? 'border-[#10B981]/35 bg-[#10B981]/15 text-[#34D399] cursor-default'
                                            : 'border-[#10B981]/40 bg-[#10B981]/15 hover:bg-[#10B981]/25 text-[#34D399]'
                                        }`}
                                      >
                                        <Wrench className="w-3 h-3" />
                                        {applied ? 'Applied' : 'Apply Fix'}
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onOpenSqlInEditor(`Perf Fix: ${f.tableName}`, f.sqlFix)
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#252C3D] bg-[#161B26] hover:bg-[#1D2432] text-[#C5CEE0]"
                                      >
                                        <Play className="w-3 h-3" />
                                        Review SQL
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="rounded bg-[#0B0E14] border border-[#1E2536] px-3 py-2 overflow-x-auto">
                                  <SqlHighlight code={f.sqlFix} language="sql" />
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    )}
                  </>
                )}

                {!perfReport && (
                  <div className="rounded-lg border border-dashed border-[#252C3D] bg-[#0F131C] p-10 text-center">
                    <Gauge className="w-8 h-8 text-[#60A5FA]/70 mx-auto mb-2.5" />
                    <p className="text-sm font-medium text-[#E6EAF2]">
                      Scan your schema for indexing &amp; key bottlenecks
                    </p>
                    <p className="text-xs text-[#68758E] mt-1 max-w-md mx-auto">
                      Click <span className="text-[#E6EAF2] font-medium">Run Performance Audit</span> to detect missing primary keys, unindexed foreign keys, missing lookup/timestamp indexes, and redundant indexes with one-click fixes and SQL previews.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Per-project AI Change History rail */}
        {showHistory && (
          <aside className="w-[290px] shrink-0 border-l border-[#252C3D] bg-[#11151E] flex flex-col overflow-hidden">
            <div className="px-3 py-2.5 border-b border-[#252C3D] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#E6EAF2]">AI Change History</span>
              <span className="font-mono text-[10px] text-[#68758E] tabular-nums">
                {history.length}
              </span>
            </div>
            <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1.5">
              {history.length === 0 ? (
                <p className="text-[11px] text-[#68758E] text-center py-6 px-2">
                  Applied AI edits are logged here with one-click revert.
                </p>
              ) : (
                history.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2.5 rounded bg-[#161B26] border border-[#252C3D] flex flex-col gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[#68758E]">
                      <span className="uppercase text-[#60A5FA]">{entry.mode}</span>
                      <span>{new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>
                    <p className="text-[11.5px] text-[#E6EAF2] leading-snug">{entry.summary}</p>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="font-mono text-[10px] text-[#68758E]">
                        {entry.model} · {entry.appliedCount} op(s)
                      </span>
                      <button
                        type="button"
                        disabled={entry.reverted}
                        onClick={() => onRevertHistory(entry.id)}
                        className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#F59E0B] hover:text-[#FCD34D] disabled:text-[#68758E] disabled:cursor-default"
                      >
                        <RotateCcw className="w-3 h-3" />
                        {entry.reverted ? 'Reverted' : 'Revert'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
