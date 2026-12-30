import React, { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  X,
  Loader2,
  Send,
  Play,
  Eye,
  AlertTriangle,
  Copy,
  Trash2,
} from 'lucide-react';
import type { CanonicalSchema, RowRecord, SqlDialect } from '../types/schema';
import {
  AI_MODEL_OPTIONS,
  type AiCopilotMessage,
  type AiModelId,
  type AiPatchOperation,
  type AiThinkingLevel,
  type AiWorkspaceMode,
} from '../types/ai';
import {
  adviseSchemaWithAi,
  analyzeSchemaWithAi,
  runAiAssistant,
} from '../services/aiSchemaService';
import { copyToClipboard } from '../utils/download';
import { SqlHighlight } from './SqlHighlight';

interface AiCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  schema: CanonicalSchema;
  sampleRows: Record<string, RowRecord[]>;
  dialect: SqlDialect;
  selectedTableName?: string;
  model: AiModelId;
  onModelChange: (model: AiModelId) => void;
  thinkingLevel: AiThinkingLevel;
  messages: AiCopilotMessage[];
  onChangeMessages: (next: AiCopilotMessage[]) => void;
  onApplyPatches: (
    mode: AiWorkspaceMode,
    summary: string,
    operations: AiPatchOperation[],
    model: AiModelId
  ) => void;
  onOpenSqlInEditor: (title: string, sql: string) => void;
  onNotify: (title: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const AiCopilotDrawer: React.FC<AiCopilotDrawerProps> = ({
  open,
  onClose,
  schema,
  sampleRows,
  dialect,
  selectedTableName,
  model,
  onModelChange,
  thinkingLevel,
  messages,
  onChangeMessages,
  onApplyPatches,
  onOpenSqlInEditor,
  onNotify,
}) => {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const feedEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!loading) {
      setElapsedSec(0);
      return;
    }
    const start = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec((Date.now() - start) / 1000);
    }, 100);
    return () => window.clearInterval(timer);
  }, [loading]);

  useEffect(() => {
    if (open) {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, loading, open]);

  const makeMsg = (msg: Omit<AiCopilotMessage, 'id' | 'timestamp'>): AiCopilotMessage => ({
    ...msg,
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
  });

  const runQuickAudit = async () => {
    setLoading(true);
    setErrorMsg(null);
    const userMsg = makeMsg({ role: 'user', text: 'Audit active schema and flag top issues.' });
    onChangeMessages([...messages.slice(-39), userMsg]);
    try {
      const res = await analyzeSchemaWithAi({
        schema,
        sampleRows,
        dialect,
        model,
        thinkingLevel,
      });
      const patches = res.data.issues.flatMap((i) => i.patches);
      onChangeMessages([
        ...messages.slice(-38),
        userMsg,
        makeMsg({
          role: 'assistant',
          mode: 'analyze',
          title: `Health ${res.data.healthScore}/100 · ${res.data.issues.length} finding(s)`,
          text: `${res.data.summary}${
            res.data.issues.length > 0
              ? '\n' + res.data.issues.map((i) => `• [${i.severity.toUpperCase()}] ${i.title}`).join('\n')
              : ''
          }`,
          patches,
          usage: res.usage,
        }),
      ]);
      onNotify(`Audit complete (${(res.usage.durationMs / 1000).toFixed(1)}s)`, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Copilot audit failed.');
    } finally {
      setLoading(false);
    }
  };

  const runQuickViews = async () => {
    setLoading(true);
    setErrorMsg(null);
    const userMsg = makeMsg({
      role: 'user',
      text: 'Suggest practical SQL views and stability improvements.',
    });
    onChangeMessages([...messages.slice(-39), userMsg]);
    try {
      const res = await adviseSchemaWithAi({
        schema,
        sampleRows,
        dialect,
        focusPrompt: 'Focus on reconciliation/reporting SQL views and missing indexes.',
        model,
        thinkingLevel,
      });
      const patches = res.data.suggestions.flatMap((s) => s.patches);
      onChangeMessages([
        ...messages.slice(-38),
        userMsg,
        makeMsg({
          role: 'assistant',
          mode: 'advise',
          title: `${res.data.suggestions.length} recommendation(s)`,
          text: res.data.suggestions.map((s) => `• ${s.title}`).join('\n'),
          patches,
          usage: res.usage,
        }),
      ]);
      onNotify(`Suggestions ready (${(res.usage.durationMs / 1000).toFixed(1)}s)`, 'success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Copilot advisor failed.');
    } finally {
      setLoading(false);
    }
  };

  const sendPrompt = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text) return;
    if (!promptOverride) setInput('');
    setLoading(true);
    setErrorMsg(null);

    const priorConversation = messages.slice(-8).map((m) => ({
      role: m.role,
      text: m.title ? `${m.title}: ${m.text}` : m.text,
      code: m.code,
    }));

    const userMsg = makeMsg({ role: 'user', text });
    onChangeMessages([...messages.slice(-39), userMsg]);

    try {
      const res = await runAiAssistant({
        task: 'nl-to-sql',
        prompt: text,
        conversation: priorConversation,
        schema,
        dialect,
        model,
        thinkingLevel,
      });
      onChangeMessages([
        ...messages.slice(-38),
        userMsg,
        makeMsg({
          role: 'assistant',
          mode: 'assist',
          title: res.data.title,
          text: res.data.summary,
          code: res.data.code,
          language: res.data.language === 'sql' ? 'sql' : 'code',
          patches: res.data.patches,
          usage: res.usage,
        }),
      ]);
      onNotify(
        `Copilot replied (${res.usage.model} · ${(res.usage.durationMs / 1000).toFixed(1)}s)`,
        'success'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Copilot request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside
      aria-label="AI Copilot drawer"
      aria-hidden={!open}
      className={`fixed top-12 right-0 bottom-0 z-40 w-[380px] max-w-[92vw] bg-[#11151E] border-l border-[#252C3D] shadow-2xl flex flex-col overflow-hidden transition-[transform,opacity,visibility] duration-200 ease-out ${
        open
          ? 'translate-x-0 opacity-100 visible'
          : 'translate-x-full opacity-0 pointer-events-none invisible'
      }`}
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 border-b border-[#252C3D] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#60A5FA]" />
          <span className="text-xs font-semibold text-[#E6EAF2]">AI Copilot</span>
          {messages.length > 0 && (
            <span className="font-mono text-[10px] text-[#68758E] tabular-nums">
              {messages.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Copilot model"
            value={model}
            onChange={(e) => onModelChange(e.target.value as AiModelId)}
            className="h-6 bg-[#161B26] border border-[#252C3D] rounded px-1.5 font-mono text-[10px] text-[#E6EAF2] outline-none"
          >
            {AI_MODEL_OPTIONS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          {messages.length > 0 && (
            <button
              type="button"
              aria-label="Clear Copilot chat"
              title="Clear conversation"
              disabled={loading}
              onClick={() => {
                onChangeMessages([]);
                setErrorMsg(null);
                onNotify('Cleared Copilot history', 'info');
              }}
              className="p-1 text-[#94A0B8] hover:text-[#EF4444] hover:bg-[#1D2432] rounded disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            aria-label="Close AI Copilot"
            onClick={onClose}
            className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quick actions */}
      <div className="px-3 py-2 border-b border-[#252C3D] bg-[#0F131C] flex flex-wrap gap-1.5 shrink-0">
        <button
          type="button"
          disabled={loading}
          onClick={() => void runQuickAudit()}
          className="px-2 py-1 text-[10.5px] font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6]/60 rounded transition-colors disabled:opacity-50"
        >
          Audit Schema
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() => void runQuickViews()}
          className="px-2 py-1 text-[10.5px] font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6]/60 rounded transition-colors disabled:opacity-50"
        >
          Suggest Views
        </button>
        <button
          type="button"
          disabled={loading}
          onClick={() =>
            void sendPrompt(
              'Identify any missing foreign-key or filter indexes and return addIndex patch operations.'
            )
          }
          className="px-2 py-1 text-[10.5px] font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6]/60 rounded transition-colors disabled:opacity-50"
        >
          Fix Indexes
        </button>
        {selectedTableName && (
          <button
            type="button"
            disabled={loading}
            onClick={() =>
              void sendPrompt(
                `Write a diagnostic summary query joining "${selectedTableName}" with its related tables.`
              )
            }
            className="px-2 py-1 text-[10.5px] font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6]/60 rounded transition-colors disabled:opacity-50"
          >
            Query {selectedTableName}
          </button>
        )}
      </div>

      {/* Conversation feed */}
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        {messages.length === 0 && (
          <div className="py-10 px-4 text-center flex flex-col items-center gap-2">
            <Sparkles className="w-6 h-6 text-[#3B82F6]/70" />
            <p className="text-xs font-medium text-[#C5CEE0]">Persistent multi-turn Copilot</p>
            <p className="text-[11px] text-[#68758E] leading-relaxed">
              Ask follow-ups like &ldquo;also add an index on that&rdquo; or &ldquo;rewrite for MySQL&rdquo;. Conversation history is saved with this project.
            </p>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`rounded-md p-2.5 text-xs ${
              m.role === 'user'
                ? 'bg-[#3B82F6]/15 border border-[#3B82F6]/30 text-[#E6EAF2] self-end max-w-[90%]'
                : 'bg-[#161B26] border border-[#252C3D] text-[#C5CEE0] flex flex-col gap-2'
            }`}
          >
            {m.title && <div className="font-semibold text-[#E6EAF2]">{m.title}</div>}
            <div className="whitespace-pre-wrap leading-relaxed text-[11.5px]">{m.text}</div>

            {m.code && (
              <div className="rounded bg-[#0B0E14] border border-[#252C3D] p-2 overflow-x-auto max-h-48">
                <SqlHighlight
                  code={m.code}
                  language={m.language === 'sql' ? 'sql' : 'code'}
                  showLineNumbers={false}
                />
              </div>
            )}

            {m.usage && (
              <div className="font-mono text-[9.5px] text-[#68758E] tabular-nums">
                {m.usage.model} · {(m.usage.durationMs / 1000).toFixed(1)}s
                {m.usage.totalTokens ? ` · ${m.usage.totalTokens} tok` : ''}
              </div>
            )}

            {m.role === 'assistant' && (m.code || (m.patches && m.patches.length > 0)) && (
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-[#252C3D]/70">
                {m.code && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyToClipboard(m.code!);
                      onNotify(ok ? 'Copied' : 'Copy failed', ok ? 'success' : 'error');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] text-[#C5CEE0] bg-[#11151E] border border-[#252C3D] rounded hover:text-[#E6EAF2]"
                  >
                    <Copy className="w-3 h-3" />
                    Copy
                  </button>
                )}
                {m.code && m.language === 'sql' && (
                  <button
                    type="button"
                    onClick={() => onOpenSqlInEditor(m.title || 'Copilot Query', m.code!)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded"
                  >
                    <Play className="w-2.5 h-2.5 fill-current" />
                    Run in SQL Editor
                  </button>
                )}
                {m.patches && m.patches.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onApplyPatches(
                        m.mode || 'assist',
                        m.title || 'Applied Copilot patch',
                        m.patches!,
                        model
                      )
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium text-[#10B981] bg-[#10B981]/15 border border-[#10B981]/30 rounded hover:bg-[#10B981]/25"
                  >
                    <Eye className="w-3 h-3" />
                    Apply {m.patches.length} Patch(es)
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {loading && (
          <div className="p-2.5 rounded-md bg-[#161B26] border border-[#252C3D] flex items-center gap-2 text-[11px] text-[#94A0B8]">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#60A5FA]" />
            <span>Thinking with {model}...</span>
            <span className="ml-auto font-mono text-[10px] text-[#68758E] tabular-nums">
              {elapsedSec.toFixed(1)}s
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="p-2.5 rounded bg-[#EF4444]/10 border border-[#EF4444]/35 text-[11px] text-[#FECACA] flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444] shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
        <div ref={feedEndRef} />
      </div>

      {/* Input box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt();
        }}
        className="p-3 border-t border-[#252C3D] bg-[#0B0E14] flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          aria-label="Ask AI Copilot"
          placeholder="Ask a question or follow up..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="flex-1 min-w-0 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1.5 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          aria-label="Send message"
          className="p-1.5 text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 rounded transition-colors shrink-0"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </aside>
  );
};
