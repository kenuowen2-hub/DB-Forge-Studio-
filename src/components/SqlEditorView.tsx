import React, { useMemo, useRef, useState } from 'react';
import {
  Play,
  Plus,
  X,
  Sparkles,
  BookOpen,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Bookmark,
  Trash2,
  FolderOpen,
  Search,
  History,
  Download,
  FileSpreadsheet,
  FileJson,
  Printer,
} from 'lucide-react';
import type {
  CanonicalSchema,
  ConnectionProfile,
  QueryHistoryEntry,
  QueryResult,
  RowRecord,
  SavedQuery,
  SqlEditorTab,
} from '../types/schema';
import { createId } from '../types/schema';
import { formatSql, getAutocompleteSuggestions, getSnippets } from '../utils/sqlFormatter';
import { runSimulatedSql } from '../utils/sqlRunner';
import { getDesktopBridge, isEngineSupportedNatively } from '../utils/desktopBridge';
import {
  copyToClipboard,
  downloadExcelRows,
  downloadPrintableTablePdf,
  downloadTextFile,
} from '../utils/download';
import { assessDestructiveSql, buildSafeCsv } from '../utils/securityHelpers';
import { SqlHighlight } from './SqlHighlight';

interface SqlEditorViewProps {
  schema: CanonicalSchema;
  connections: ConnectionProfile[];
  sampleRows: Record<string, RowRecord[]>;
  onUpdateRows: (next: Record<string, RowRecord[]>) => void;
  tabs: SqlEditorTab[];
  onUpdateTabs: (tabs: SqlEditorTab[]) => void;
  activeTabId: string;
  onActiveTabChange: (id: string) => void;
  savedQueries: SavedQuery[];
  onSaveQuery: (query: { title: string; sql: string; folder?: string }) => void;
  onDeleteSavedQuery: (id: string) => void;
  queryHistory?: QueryHistoryEntry[];
  onRecordQueryHistory?: (entry: Omit<QueryHistoryEntry, 'id'>) => void;
  onClearQueryHistory?: () => void;
  canRunWriteSql?: boolean;
  canRunDestructive?: boolean;
  onLog: (
    level: 'info' | 'success' | 'warning' | 'error',
    message: string,
    durationMs?: number
  ) => void;
  onNotify: (title: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const SqlEditorView: React.FC<SqlEditorViewProps> = ({
  schema,
  connections,
  sampleRows,
  onUpdateRows,
  tabs,
  onUpdateTabs,
  activeTabId,
  onActiveTabChange,
  savedQueries,
  onSaveQuery,
  onDeleteSavedQuery,
  queryHistory = [],
  onRecordQueryHistory,
  onClearQueryHistory,
  canRunWriteSql = true,
  canRunDestructive = true,
  onLog,
  onNotify,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [showSnippets, setShowSnippets] = useState(true);
  const [railTab, setRailTab] = useState<'saved' | 'history' | 'snippets'>('saved');
  const [savedSearch, setSavedSearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'ok' | 'error'>('all');
  const [saveFormOpen, setSaveFormOpen] = useState(false);
  const [saveTitle, setSaveTitle] = useState('');
  const [saveFolder, setSaveFolder] = useState('');
  const [acPrefix, setAcPrefix] = useState('');
  const [acIndex, setAcIndex] = useState(0);
  const [targetConnectionId, setTargetConnectionId] = useState<string>('__memory__');
  const [isExecuting, setIsExecuting] = useState(false);
  const [destructiveModal, setDestructiveModal] = useState<{
    sql: string;
    reasons: string[];
  } | null>(null);

  const desktopBridge = useMemo(() => getDesktopBridge(), []);
  const liveConnections = useMemo(
    () => connections.filter((c) => isEngineSupportedNatively(c.engine)),
    [connections]
  );

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const snippets = useMemo(() => getSnippets(schema), [schema]);
  const suggestions = useMemo(
    () => (acPrefix.length >= 1 ? getAutocompleteSuggestions(acPrefix, schema) : []),
    [acPrefix, schema]
  );

  const filteredSavedQueries = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    if (!q) return savedQueries;
    return savedQueries.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.sql.toLowerCase().includes(q) ||
        (item.folder || '').toLowerCase().includes(q)
    );
  }, [savedQueries, savedSearch]);

  const filteredHistory = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    return queryHistory.filter((item) => {
      if (historyFilter !== 'all' && item.status !== historyFilter) return false;
      if (q && !item.sql.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [queryHistory, historyFilter, savedSearch]);

  const openInNewTab = (title: string, sql: string) => {
    const newTab: SqlEditorTab = {
      id: createId('sqltab'),
      title: title.slice(0, 28),
      sql,
    };
    onUpdateTabs([...tabs, newTab]);
    onActiveTabChange(newTab.id);
  };

  const updateActiveSql = (sql: string) => {
    onUpdateTabs(tabs.map((t) => (t.id === activeTab.id ? { ...t, sql } : t)));
  };

  const addTab = () => {
    const newTab: SqlEditorTab = {
      id: createId('sqltab'),
      title: `Query ${tabs.length + 1}`,
      sql: `SELECT *\nFROM ${schema.tables[0]?.name || 'users'}\nLIMIT 20;`,
    };
    onUpdateTabs([...tabs, newTab]);
    onActiveTabChange(newTab.id);
  };

  const closeTab = (id: string) => {
    if (tabs.length <= 1) return;
    const next = tabs.filter((t) => t.id !== id);
    onUpdateTabs(next);
    if (activeTabId === id) onActiveTabChange(next[0].id);
  };

  const isWriteStatement = (sql: string) => {
    const stripped = sql
      .replace(/--[^\n]*/g, ' ')
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .trim()
      .toUpperCase();
    return /^(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|TRUNCATE|REPLACE)\b/.test(stripped);
  };

  const executeSql = async (sqlToRun: string) => {
    const liveProfile =
      desktopBridge && targetConnectionId !== '__memory__'
        ? liveConnections.find((c) => c.id === targetConnectionId)
        : undefined;

    if (desktopBridge && liveProfile) {
      setIsExecuting(true);
      try {
        const res = await desktopBridge.executeQuery({
          profile: liveProfile,
          sql: sqlToRun,
        });
        setResult({
          columns: res.columns,
          rows: res.rows,
          rowCount: res.rowCount,
          affectedRows: res.affectedRows,
          durationMs: res.durationMs,
          message: res.message,
          statementType: res.statementType,
          error: res.error,
        });
        onRecordQueryHistory?.({
          sql: sqlToRun,
          executedAt: new Date().toISOString(),
          durationMs: res.durationMs,
          statementType: res.statementType,
          rowCount: res.rowCount,
          status: res.ok ? 'ok' : 'error',
          error: res.error,
        });
        onLog(res.ok ? 'success' : 'error', `[${liveProfile.name}] ${res.message}`, res.durationMs);
        if (!res.ok) {
          onNotify(res.error || res.message, 'error');
        } else if (res.affectedRows !== undefined) {
          onNotify(res.message, 'success');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unexpected IPC query error.';
        setResult({
          columns: [],
          rows: [],
          rowCount: 0,
          durationMs: 0,
          message: msg,
          statementType: 'ERROR',
          error: msg,
        });
        onRecordQueryHistory?.({
          sql: sqlToRun,
          executedAt: new Date().toISOString(),
          durationMs: 0,
          statementType: 'ERROR',
          rowCount: 0,
          status: 'error',
          error: msg,
        });
        onLog('error', msg);
        onNotify(msg, 'error');
      } finally {
        setIsExecuting(false);
      }
      return;
    }

    const outcome = runSimulatedSql(sqlToRun, schema, sampleRows);
    setResult(outcome.result);
    if (outcome.nextRows) {
      onUpdateRows(outcome.nextRows);
    }
    onRecordQueryHistory?.({
      sql: sqlToRun,
      executedAt: new Date().toISOString(),
      durationMs: outcome.result.durationMs,
      statementType: outcome.result.statementType,
      rowCount: outcome.result.rowCount,
      status: outcome.result.statementType === 'ERROR' ? 'error' : 'ok',
      error: outcome.result.error,
    });
    onLog(
      outcome.result.statementType === 'ERROR' ? 'error' : 'success',
      outcome.result.message,
      outcome.result.durationMs
    );
    if (outcome.result.statementType === 'ERROR') {
      onNotify(outcome.result.message, 'error');
    } else if (outcome.result.affectedRows !== undefined) {
      onNotify(outcome.result.message, 'success');
    }
  };

  const handleRun = async () => {
    const sqlToRun = activeTab.sql;
    if (!canRunWriteSql && isWriteStatement(sqlToRun)) {
      const msg = 'Read-only role policy blocks write/DDL SQL statements. Switch to Admin or Editor to run mutations.';
      onLog('warning', msg);
      onNotify('Blocked by read-only workspace role', 'warning');
      return;
    }

    const risk = assessDestructiveSql(sqlToRun);
    if (risk.isDestructive) {
      if (!canRunDestructive) {
        onLog('warning', `Destructive SQL blocked by role policy: ${risk.reasons[0]}`);
        onNotify('Destructive SQL requires the Admin role', 'warning');
        return;
      }
      setDestructiveModal({ sql: sqlToRun, reasons: risk.reasons });
      return;
    }

    await executeSql(sqlToRun);
  };

  const handleFormat = () => {
    updateActiveSql(formatSql(activeTab.sql));
    onNotify('SQL formatted', 'info');
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    updateActiveSql(val);
    const caret = e.target.selectionStart;
    const before = val.slice(0, caret);
    const wordM = before.match(/([a-zA-Z_][a-zA-Z0-9_]*)$/);
    setAcPrefix(wordM ? wordM[1] : '');
    setAcIndex(0);
  };

  const applySuggestion = (label: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const caret = el.selectionStart;
    const before = activeTab.sql.slice(0, caret - acPrefix.length);
    const after = activeTab.sql.slice(caret);
    const nextSql = `${before}${label}${after}`;
    updateActiveSql(nextSql);
    setAcPrefix('');
    setTimeout(() => {
      el.focus();
      const pos = before.length + label.length;
      el.setSelectionRange(pos, pos);
    }, 0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleRun();
      return;
    }
    if (suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setAcIndex((i) => (i + 1) % suggestions.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setAcIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        applySuggestion(suggestions[acIndex].label);
      } else if (e.key === 'Escape') {
        setAcPrefix('');
      }
    }
  };

  const exportResultCsv = () => {
    if (!result || result.columns.length === 0) return;
    const csv = buildSafeCsv(result.columns, result.rows);
    downloadTextFile('query_results.csv', csv, 'text/csv;charset=utf-8');
    onNotify(`Exported safe query_results.csv (${result.rows.length} rows)`, 'success');
  };

  const exportResultExcel = () => {
    if (!result || result.columns.length === 0) return;
    downloadExcelRows('Results', result.columns, result.rows, 'query_results.xlsx');
    onNotify(`Exported query_results.xlsx (${result.rows.length} rows)`, 'success');
  };

  const exportResultJson = () => {
    if (!result || result.columns.length === 0) return;
    downloadTextFile(
      'query_results.json',
      JSON.stringify(result.rows, null, 2),
      'application/json;charset=utf-8'
    );
    onNotify(`Exported query_results.json (${result.rows.length} rows)`, 'success');
  };

  const exportResultPdf = () => {
    if (!result || result.columns.length === 0) return;
    const ok = downloadPrintableTablePdf(
      `SQL Results — ${activeTab.title}`,
      `${result.rowCount} row(s) · Executed in ${result.durationMs}ms`,
      result.columns,
      result.rows
    );
    onNotify(ok ? 'Opened print dialog — choose "Save as PDF"' : 'Print dialog failed', ok ? 'info' : 'error');
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-[#0B0E14] relative">
      {/* Tab bar + toolbar */}
      <div className="min-h-10 bg-[#11151E] border-b border-[#252C3D] flex flex-wrap items-center justify-between px-2 py-1 gap-2 shrink-0">
        <div className="flex items-center gap-1 overflow-x-auto min-w-0 max-w-full">
          {tabs.map((tab) => {
            const active = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer transition-colors shrink-0 ${
                  active
                    ? 'bg-[#1D2432] text-[#E6EAF2] border border-[#323B52]'
                    : 'text-[#94A0B8] hover:text-[#E6EAF2] border border-transparent'
                }`}
                onClick={() => onActiveTabChange(tab.id)}
              >
                <span className="font-mono text-[11.5px] whitespace-nowrap">{tab.title}</span>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Close ${tab.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className="text-[#68758E] hover:text-[#E6EAF2]"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={addTab}
            aria-label="New SQL tab"
            className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {desktopBridge && liveConnections.length > 0 && (
            <select
              aria-label="Query execution target"
              value={targetConnectionId}
              onChange={(e) => setTargetConnectionId(e.target.value)}
              className="h-7 max-w-[180px] bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 text-[11.5px] text-[#E6EAF2] outline-none"
            >
              <option value="__memory__">In-Memory Preview</option>
              {liveConnections.map((conn) => (
                <option key={conn.id} value={conn.id}>
                  {conn.name} ({conn.engine})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              setSaveTitle(activeTab.title);
              setSaveFormOpen((v) => !v);
              setShowSnippets(true);
              setRailTab('saved');
            }}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6] rounded transition-colors whitespace-nowrap cursor-pointer"
          >
            <Bookmark className="w-3.5 h-3.5 text-[#F59E0B]" />
            Save
          </button>
          <button
            type="button"
            onClick={() => setShowSnippets((s) => !s)}
            className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
              showSnippets
                ? 'bg-[#1D2432] text-[#E6EAF2]'
                : 'text-[#94A0B8] hover:text-[#E6EAF2]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Library
          </button>
          <button
            type="button"
            onClick={handleFormat}
            className="flex items-center gap-1.5 px-2.5 py-1 text-xs text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#38BDF8]" />
            Format
          </button>
          <button
            type="button"
            onClick={async () => {
              const ok = await copyToClipboard(activeTab.sql);
              onNotify(ok ? 'Query copied to clipboard' : 'Copy failed', ok ? 'success' : 'error');
            }}
            aria-label="Copy SQL query"
            className="p-1.5 text-[#94A0B8] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={isExecuting}
            onClick={() => void handleRun()}
            className="flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 rounded transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3 h-3 fill-current" />
            {isExecuting ? 'Running...' : 'Run Query'}
          </button>
        </div>
      </div>

      {/* Main split */}
      <div className="flex-1 flex flex-col xl:flex-row min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Code editor with highlighted overlay */}
          <div className="relative h-[44%] min-h-[160px] border-b border-[#252C3D] bg-[#0D1118] overflow-hidden">
            <div
              ref={highlightRef}
              className="absolute inset-0 pointer-events-none p-3 overflow-hidden"
            >
              <SqlHighlight
                code={activeTab.sql + '\n'}
                language="sql"
                showLineNumbers={false}
                className="overflow-visible"
              />
            </div>
            <textarea
              ref={textareaRef}
              aria-label="SQL query editor"
              value={activeTab.sql}
              onChange={handleTextareaChange}
              onKeyDown={handleKeyDown}
              onScroll={(e) => {
                if (highlightRef.current) {
                  highlightRef.current.scrollTop = e.currentTarget.scrollTop;
                  highlightRef.current.scrollLeft = e.currentTarget.scrollLeft;
                }
              }}
              onBlur={() => setTimeout(() => setAcPrefix(''), 120)}
              spellCheck={false}
              className="absolute inset-0 w-full h-full p-3 bg-transparent text-transparent caret-[#E6EAF2] font-mono text-[12px] leading-[1.65] resize-none outline-none overflow-auto selection:bg-[#3B82F6]/35 whitespace-pre"
            />

            {/* Autocomplete popup */}
            {suggestions.length > 0 && (
              <div className="absolute right-3 top-3 z-20 w-60 bg-[#161B26] border border-[#323B52] rounded-md shadow-xl overflow-hidden">
                <div className="px-2.5 py-1 text-[10px] text-[#68758E] border-b border-[#252C3D]">
                  Tab to insert · {suggestions.length} matches
                </div>
                {suggestions.map((item, i) => (
                  <button
                    key={`${item.kind}-${item.label}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applySuggestion(item.label);
                    }}
                    className={`w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left text-[11.5px] font-mono ${
                      i === acIndex ? 'bg-[#3B82F6]/20 text-[#E6EAF2]' : 'text-[#C5CEE0]'
                    }`}
                  >
                    <span className="truncate">{item.label}</span>
                    <span className="text-[10px] text-[#68758E] shrink-0">
                      {item.detail || item.kind}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Results pane */}
          <div className="flex-1 flex flex-col min-h-0 bg-[#0B0E14]">
            <div className="min-h-8 px-3 py-1 border-b border-[#252C3D] bg-[#11151E] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A0B8] shrink-0">
              <span>
                {result ? (
                  <span className="inline-flex items-center gap-1.5">
                    {result.statementType === 'ERROR' ? (
                      <AlertCircle className="w-3.5 h-3.5 text-[#EF4444]" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
                    )}
                    <span className="text-[#E6EAF2]">{result.message}</span>
                  </span>
                ) : (
                  'Press Ctrl+Enter or Run Query to execute against in-memory sample data.'
                )}
              </span>
              <div className="flex items-center gap-2">
                {result && result.columns.length > 0 && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={exportResultCsv}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#161B26] border border-[#252C3D] text-[10.5px] text-[#C5CEE0] hover:text-[#E6EAF2] cursor-pointer"
                    >
                      <Download className="w-2.5 h-2.5" />
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={exportResultExcel}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#161B26] border border-[#252C3D] text-[10.5px] text-[#C5CEE0] hover:text-[#E6EAF2] cursor-pointer"
                    >
                      <FileSpreadsheet className="w-2.5 h-2.5 text-[#34D399]" />
                      XLSX
                    </button>
                    <button
                      type="button"
                      onClick={exportResultJson}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#161B26] border border-[#252C3D] text-[10.5px] text-[#C5CEE0] hover:text-[#E6EAF2] cursor-pointer"
                    >
                      <FileJson className="w-2.5 h-2.5 text-[#60A5FA]" />
                      JSON
                    </button>
                    <button
                      type="button"
                      onClick={exportResultPdf}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#161B26] border border-[#252C3D] text-[10.5px] text-[#C5CEE0] hover:text-[#E6EAF2] cursor-pointer"
                    >
                      <Printer className="w-2.5 h-2.5 text-[#F59E0B]" />
                      PDF
                    </button>
                  </div>
                )}
                {result && (
                  <span className="font-mono text-[#68758E] tabular-nums">
                    {result.durationMs}ms
                  </span>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              {result?.error && (
                <div className="p-4 text-xs text-[#FCA5A5] font-mono">{result.error}</div>
              )}

              {result && result.columns.length > 0 && (
                <table className="w-full border-collapse text-left font-mono text-[11.5px]">
                  <thead className="sticky top-0 bg-[#161B26] border-b border-[#252C3D]">
                    <tr>
                      <th className="px-3 py-2 text-[#68758E] font-medium w-10 text-right">#</th>
                      {result.columns.map((col) => (
                        <th
                          key={col}
                          className="px-3 py-2 text-[#C5CEE0] font-semibold border-l border-[#252C3D]/60 whitespace-nowrap"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="border-b border-[#252C3D]/50 hover:bg-[#161B26]/70"
                      >
                        <td className="px-3 py-1.5 text-[#68758E] text-right tabular-nums">
                          {rIdx + 1}
                        </td>
                        {result.columns.map((col) => {
                          const v = row[col];
                          return (
                            <td
                              key={col}
                              className="px-3 py-1.5 border-l border-[#252C3D]/40 whitespace-nowrap max-w-[260px] truncate tabular-nums"
                            >
                              {v === null || v === undefined ? (
                                <span className="text-[#68758E] italic">NULL</span>
                              ) : typeof v === 'boolean' ? (
                                <span className={v ? 'text-[#10B981]' : 'text-[#F59E0B]'}>
                                  {String(v)}
                                </span>
                              ) : typeof v === 'number' ? (
                                <span className="text-[#C4B5FD]">{v}</span>
                              ) : (
                                <span className="text-[#E6EAF2]">{String(v)}</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {result && result.statementType === 'SELECT' && result.rowCount === 0 && (
                <p className="p-6 text-center text-xs text-[#68758E]">
                  Query returned 0 rows.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Saved Queries, History & Snippets sidebar */}
        {showSnippets && (
          <aside className="w-full xl:w-[276px] max-h-60 xl:max-h-none shrink-0 border-t xl:border-t-0 xl:border-l border-[#252C3D] bg-[#11151E] flex flex-col overflow-hidden">
            <div className="grid grid-cols-3 border-b border-[#252C3D] shrink-0">
              <button
                type="button"
                onClick={() => setRailTab('saved')}
                className={`py-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                  railTab === 'saved'
                    ? 'text-[#E6EAF2] border-b-2 border-[#3B82F6] bg-[#161B26]/50'
                    : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                }`}
              >
                Saved ({savedQueries.length})
              </button>
              <button
                type="button"
                onClick={() => setRailTab('history')}
                className={`py-2 text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1 ${
                  railTab === 'history'
                    ? 'text-[#E6EAF2] border-b-2 border-[#3B82F6] bg-[#161B26]/50'
                    : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                }`}
              >
                <History className="w-3 h-3" />
                History ({queryHistory.length})
              </button>
              <button
                type="button"
                onClick={() => setRailTab('snippets')}
                className={`py-2 text-[11px] font-semibold transition-colors cursor-pointer ${
                  railTab === 'snippets'
                    ? 'text-[#E6EAF2] border-b-2 border-[#3B82F6] bg-[#161B26]/50'
                    : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                }`}
              >
                Snippets
              </button>
            </div>

            {railTab === 'saved' && (
              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
                {saveFormOpen && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const clean = saveTitle.trim() || activeTab.title;
                      onSaveQuery({
                        title: clean,
                        sql: activeTab.sql,
                        folder: saveFolder.trim() || undefined,
                      });
                      setSaveFormOpen(false);
                      setSaveFolder('');
                      onNotify(`Saved "${clean}" to query library`, 'success');
                    }}
                    className="p-2.5 rounded bg-[#161B26] border border-[#3B82F6]/40 flex flex-col gap-2"
                  >
                    <input
                      type="text"
                      aria-label="Saved query title"
                      placeholder="Query title..."
                      value={saveTitle}
                      onChange={(e) => setSaveTitle(e.target.value)}
                      className="bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 text-[11.5px] text-[#E6EAF2] outline-none"
                    />
                    <input
                      type="text"
                      aria-label="Saved query folder"
                      placeholder="Folder / tag (optional)"
                      value={saveFolder}
                      onChange={(e) => setSaveFolder(e.target.value)}
                      className="bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 text-[11px] text-[#E6EAF2] outline-none"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSaveFormOpen(false)}
                        className="px-2 py-1 text-[10.5px] text-[#94A0B8] hover:text-[#E6EAF2]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-2.5 py-1 text-[10.5px] font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded"
                      >
                        Save Query
                      </button>
                    </div>
                  </form>
                )}

                <div className="relative">
                  <Search className="w-3 h-3 text-[#68758E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Search saved queries"
                    placeholder="Filter saved queries..."
                    value={savedSearch}
                    onChange={(e) => setSavedSearch(e.target.value)}
                    className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded pl-7 pr-2 py-1 text-[11px] text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                  />
                </div>

                {filteredSavedQueries.length === 0 ? (
                  <div className="py-6 text-center text-[11px] text-[#68758E]">
                    {savedQueries.length === 0
                      ? 'Click Save above to bookmark queries with this project.'
                      : 'No saved queries match your filter.'}
                  </div>
                ) : (
                  filteredSavedQueries.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6]/60 transition-colors flex flex-col gap-1"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateActiveSql(item.sql)}
                          className="text-left text-[11.5px] font-medium text-[#E6EAF2] hover:text-[#60A5FA] truncate flex-1 cursor-pointer"
                        >
                          {item.title}
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            title="Open in new tab"
                            aria-label={`Open ${item.title} in new tab`}
                            onClick={() => openInNewTab(item.title, item.sql)}
                            className="p-0.5 text-[#68758E] hover:text-[#E6EAF2] cursor-pointer"
                          >
                            <FolderOpen className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="Delete saved query"
                            aria-label={`Delete saved query ${item.title}`}
                            onClick={() => onDeleteSavedQuery(item.id)}
                            className="p-0.5 text-[#68758E] hover:text-[#EF4444] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      {item.folder && (
                        <span className="font-mono text-[9.5px] text-[#F59E0B]">{item.folder}</span>
                      )}
                      <pre className="font-mono text-[10px] text-[#68758E] truncate">
                        {item.sql.split('\n')[0]}
                      </pre>
                    </div>
                  ))
                )}
              </div>
            )}

            {railTab === 'history' && (
              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    {(['all', 'ok', 'error'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setHistoryFilter(st)}
                        className={`px-2 py-0.5 rounded text-[10.5px] font-medium capitalize cursor-pointer ${
                          historyFilter === st
                            ? 'bg-[#3B82F6]/20 text-[#93C5FD]'
                            : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  {queryHistory.length > 0 && onClearQueryHistory && (
                    <button
                      type="button"
                      onClick={onClearQueryHistory}
                      className="text-[10.5px] text-[#94A0B8] hover:text-[#EF4444] cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-3 h-3 text-[#68758E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Search query history"
                    placeholder="Filter history..."
                    value={savedSearch}
                    onChange={(e) => setSavedSearch(e.target.value)}
                    className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded pl-7 pr-2 py-1 text-[11px] text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                  />
                </div>

                {filteredHistory.length === 0 ? (
                  <div className="py-6 text-center text-[11px] text-[#68758E]">
                    Executed queries are recorded here automatically.
                  </div>
                ) : (
                  filteredHistory.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updateActiveSql(item.sql)}
                      className="text-left p-2.5 rounded bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6]/60 transition-colors flex flex-col gap-1 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span
                          className={`font-mono font-semibold ${
                            item.status === 'error' ? 'text-[#EF4444]' : 'text-[#10B981]'
                          }`}
                        >
                          {item.statementType}
                        </span>
                        <span className="font-mono text-[#68758E] tabular-nums">
                          {item.durationMs}ms ·{' '}
                          {new Date(item.executedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <pre className="font-mono text-[10.5px] text-[#C5CEE0] truncate">
                        {item.sql.replace(/\s+/g, ' ').trim()}
                      </pre>
                      {item.error && (
                        <p className="text-[10px] text-[#FCA5A5] truncate">{item.error}</p>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}

            {railTab === 'snippets' && (
              <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
                <p className="text-[10.5px] text-[#68758E] mb-1">
                  Click any snippet to load it into the active tab.
                </p>
                {snippets.map((snip) => (
                  <button
                    key={snip.title}
                    type="button"
                    onClick={() => updateActiveSql(snip.sql)}
                    className="text-left p-2.5 rounded bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6]/60 transition-colors cursor-pointer"
                  >
                    <div className="text-[11.5px] font-medium text-[#E6EAF2]">{snip.title}</div>
                    <pre className="mt-1 font-mono text-[10px] text-[#68758E] truncate">
                      {snip.sql.split('\n')[0]}
                    </pre>
                  </button>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Destructive SQL confirmation modal */}
      {destructiveModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm destructive SQL execution"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full rounded-xl bg-[#11151E] border border-[#EF4444]/40 shadow-2xl p-5 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-semibold text-[#E6EAF2]">
                  Destructive SQL detected
                </h2>
                <p className="text-xs text-[#94A0B8] mt-0.5">
                  Review this statement carefully before executing it against your dataset.
                </p>
              </div>
            </div>
            <ul className="list-disc list-inside text-[11.5px] text-[#FECACA] space-y-0.5 bg-[#EF4444]/10 border border-[#EF4444]/25 rounded-md p-2.5">
              {destructiveModal.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
            <pre className="rounded bg-[#0B0E14] border border-[#252C3D] p-2.5 font-mono text-[11px] text-[#E6EAF2] max-h-32 overflow-auto whitespace-pre-wrap">
              {destructiveModal.sql}
            </pre>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDestructiveModal(null)}
                className="px-3 py-1.5 rounded text-xs font-medium text-[#C5CEE0] bg-[#161B26] border border-[#252C3D] hover:bg-[#1D2432] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const sql = destructiveModal.sql;
                  setDestructiveModal(null);
                  void executeSql(sql);
                }}
                className="px-3 py-1.5 rounded text-xs font-semibold text-white bg-[#EF4444] hover:bg-[#DC2626] cursor-pointer"
              >
                Run Destructive Query
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
