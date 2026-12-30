import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Database,
  Info,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CanonicalSchema,
  SchemaIndex,
  SqlDialect,
} from '../types/schema';
import {
  INDEX_QUERY_PATTERNS,
  analyzeCompositeIndexDraft,
  buildAutoIndexName,
  buildSchemaIndexFromDraft,
  compileIndexPreviewSql,
  recommendCompositeIndexes,
  type IndexDraft,
  type IndexQueryPattern,
  type IndexRecommendation,
} from '../utils/compositeIndex';
import { SqlHighlight } from './SqlHighlight';

interface CompositeIndexWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  schema: CanonicalSchema;
  dialect: SqlDialect;
  initialTableId?: string | null;
  onCreateIndex: (tableId: string, index: SchemaIndex) => void;
}

export const CompositeIndexWizardModal: React.FC<CompositeIndexWizardModalProps> = ({
  isOpen,
  onClose,
  schema,
  dialect,
  initialTableId,
  onCreateIndex,
}) => {
  const [tableId, setTableId] = useState<string>('');
  const [selectedPattern, setSelectedPattern] = useState<IndexQueryPattern>('equality_sort');
  const [columns, setColumns] = useState<string[]>([]);
  const [directions, setDirections] = useState<('ASC' | 'DESC')[]>([]);
  const [unique, setUnique] = useState<boolean>(false);
  const [indexType, setIndexType] = useState<'BTREE' | 'HASH' | 'GIN'>('BTREE');
  const [whereClause, setWhereClause] = useState<string>('');
  const [customName, setCustomName] = useState<string>('');
  const [nameEdited, setNameEdited] = useState<boolean>(false);
  const [addColChoice, setAddColChoice] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    const defaultTable =
      (initialTableId && schema.tables.find((t) => t.id === initialTableId)) ||
      schema.tables[0];
    setTableId(defaultTable?.id ?? '');
    setSelectedPattern('equality_sort');
    setColumns([]);
    setDirections([]);
    setUnique(false);
    setIndexType('BTREE');
    setWhereClause('');
    setCustomName('');
    setNameEdited(false);
    setAddColChoice('');
  }, [isOpen, initialTableId, schema.tables]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const activeTable = useMemo(
    () => schema.tables.find((t) => t.id === tableId) ?? null,
    [schema.tables, tableId]
  );

  const recommendations = useMemo(
    () => (activeTable ? recommendCompositeIndexes(activeTable, schema) : []),
    [activeTable, schema]
  );

  const availableColumns = useMemo(() => {
    if (!activeTable) return [];
    const chosen = new Set(columns);
    return activeTable.columns.filter((c) => !chosen.has(c.name));
  }, [activeTable, columns]);

  const autoName = useMemo(
    () => (activeTable ? buildAutoIndexName(activeTable.name, columns, unique) : ''),
    [activeTable, columns, unique]
  );

  const effectiveName = nameEdited ? customName : autoName;

  const draft: IndexDraft = useMemo(
    () => ({
      name: effectiveName,
      columns,
      columnDirections: directions,
      unique,
      type: indexType,
      whereClause,
    }),
    [effectiveName, columns, directions, unique, indexType, whereClause]
  );

  const previewSql = useMemo(
    () =>
      activeTable
        ? compileIndexPreviewSql(activeTable.name, draft, dialect)
        : '-- Add a table first to build indexes',
    [activeTable, draft, dialect]
  );

  const hints = useMemo(
    () => (activeTable ? analyzeCompositeIndexDraft(activeTable, draft, dialect) : []),
    [activeTable, draft, dialect]
  );

  if (!isOpen) return null;

  const handleSelectTable = (nextId: string) => {
    setTableId(nextId);
    setColumns([]);
    setDirections([]);
    setWhereClause('');
    setNameEdited(false);
    setCustomName('');
    setAddColChoice('');
  };

  const handleApplyPattern = (patternId: IndexQueryPattern) => {
    setSelectedPattern(patternId);
    const preset = INDEX_QUERY_PATTERNS.find((p) => p.id === patternId);
    if (preset) {
      setUnique(preset.suggestUnique);
      setIndexType(preset.suggestType);
    }
  };

  const handleApplyRecommendation = (rec: IndexRecommendation) => {
    setSelectedPattern(rec.pattern);
    setColumns([...rec.columns]);
    setDirections([...rec.directions]);
    setUnique(rec.unique);
    setIndexType(rec.type);
    setNameEdited(false);
    setCustomName('');
  };

  const handleAddColumn = (colName: string) => {
    if (!colName || columns.includes(colName)) return;
    setColumns((prev) => [...prev, colName]);
    setDirections((prev) => [...prev, 'ASC']);
    setAddColChoice('');
  };

  const handleRemoveColumn = (idx: number) => {
    setColumns((prev) => prev.filter((_, i) => i !== idx));
    setDirections((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleMoveColumn = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= columns.length) return;
    setColumns((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
    setDirections((prev) => {
      const next = [...prev];
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleToggleDir = (idx: number) => {
    setDirections((prev) => {
      const next = [...prev];
      next[idx] = next[idx] === 'DESC' ? 'ASC' : 'DESC';
      return next;
    });
  };

  const handleCreate = () => {
    if (!activeTable || columns.length === 0) return;
    const newIndex = buildSchemaIndexFromDraft(
      activeTable.name,
      draft,
      `idx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    );
    onCreateIndex(activeTable.id, newIndex);
    onClose();
  };

  const hasNameCollision =
    Boolean(activeTable) &&
    columns.length > 0 &&
    activeTable!.indexes.some(
      (i) => i.name.toLowerCase() === (effectiveName.trim() || autoName).toLowerCase()
    );

  const supportsPartial =
    dialect === 'postgres' || dialect === 'sqlite' || dialect === 'mssql';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Composite Index Wizard"
        className="flex max-h-[90vh] w-full max-w-[960px] flex-col overflow-hidden rounded-lg border border-[#252C3D] bg-[#11151E] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#252C3D] bg-[#161B26] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[#60A5FA]">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold text-[#E6EAF2]">
                Composite Index Wizard
              </h2>
              <p className="text-[11px] text-[#68758E]">
                Optimize multi-column queries using leftmost-prefix (ESR) ordering · {dialect.toUpperCase()}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Composite Index Wizard"
            className="rounded p-1.5 text-[#68758E] transition hover:bg-[#1E2536] hover:text-[#E6EAF2]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-12">
          {/* Left pane: Table, Pattern & Recommendations */}
          <div className="space-y-4 border-b border-[#252C3D] p-4 md:col-span-5 md:border-b-0 md:border-r">
            <div>
              <label
                htmlFor="idx-wizard-table"
                className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#94A0B8]"
              >
                <Database className="h-3.5 w-3.5 text-[#60A5FA]" />
                Target Table
              </label>
              <select
                id="idx-wizard-table"
                value={tableId}
                onChange={(e) => handleSelectTable(e.target.value)}
                className="w-full rounded-md border border-[#252C3D] bg-[#0B0E14] px-3 py-2 font-mono text-[12px] text-[#E6EAF2] outline-none focus:border-[#3B82F6]"
              >
                {schema.tables.length === 0 ? (
                  <option value="">No tables in schema</option>
                ) : (
                  schema.tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.columns.length} cols · {t.indexes.length} idx)
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Smart Recommendations */}
            {recommendations.length > 0 && (
              <div>
                <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[#94A0B8]">
                  <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
                  Recommended Indexes
                </div>
                <div className="space-y-1.5">
                  {recommendations.map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => handleApplyRecommendation(rec)}
                      className="group w-full rounded-md border border-[#252C3D] bg-[#0B0E14] p-2.5 text-left transition hover:border-[#3B82F6]/60 hover:bg-[#161B26]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11.5px] font-semibold text-[#E6EAF2] group-hover:text-[#93C5FD]">
                          {rec.title}
                        </span>
                        <span className="rounded border border-[#252C3D] bg-[#161B26] px-1.5 py-0.5 text-[9.5px] font-medium text-[#60A5FA]">
                          Use
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10.5px] text-[#68758E]">{rec.reason}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Query Pattern Presets */}
            <div>
              <div className="mb-1.5 text-[11px] font-medium uppercase tracking-wider text-[#94A0B8]">
                Query Pattern
              </div>
              <div className="space-y-1.5">
                {INDEX_QUERY_PATTERNS.map((pattern) => {
                  const active = selectedPattern === pattern.id;
                  return (
                    <button
                      key={pattern.id}
                      type="button"
                      onClick={() => handleApplyPattern(pattern.id)}
                      className={`w-full rounded-md border px-2.5 py-2 text-left transition ${
                        active
                          ? 'border-[#3B82F6] bg-[#1D2940]/60 text-[#E6EAF2]'
                          : 'border-[#252C3D] bg-[#0B0E14] text-[#94A0B8] hover:border-[#3B82F6]/40 hover:text-[#E6EAF2]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11.5px] font-medium">{pattern.label}</span>
                        {pattern.suggestUnique && (
                          <span className="rounded bg-[#10B981]/15 px-1.5 py-0.5 text-[9px] font-semibold text-[#34D399]">
                            UNIQUE
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] text-[#68758E]">{pattern.description}</p>
                      <code className="mt-1 block truncate font-mono text-[9.5px] text-[#60A5FA]/80">
                        {pattern.exampleSql}
                      </code>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right pane: Ordered Columns, Options, Hints & Live SQL */}
          <div className="space-y-4 p-4 md:col-span-7">
            {/* Ordered Column Builder */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-[#94A0B8]">
                  Ordered Index Columns ({columns.length})
                </span>
                <span className="text-[10px] text-[#68758E]">
                  Leftmost column serves single-column filters first
                </span>
              </div>

              <div className="rounded-md border border-[#252C3D] bg-[#0B0E14] p-2.5">
                {columns.length === 0 ? (
                  <p className="py-3 text-center text-[11.5px] text-[#68758E]">
                    Pick a recommended index on the left or add columns below.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {columns.map((colName, idx) => {
                      const colMeta = activeTable?.columns.find((c) => c.name === colName);
                      const dir = directions[idx] || 'ASC';
                      return (
                        <div
                          key={colName}
                          className="flex items-center justify-between gap-2 rounded border border-[#252C3D] bg-[#161B26] px-2.5 py-1.5"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#1D2940] font-mono text-[10px] font-semibold text-[#93C5FD]">
                              {idx + 1}
                            </span>
                            <span className="truncate font-mono text-[12px] font-medium text-[#E6EAF2]">
                              {colName}
                            </span>
                            {colMeta && (
                              <span className="hidden truncate font-mono text-[10px] text-[#68758E] sm:inline">
                                {colMeta.type}
                                {colMeta.length ? `(${colMeta.length})` : ''}
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {indexType === 'BTREE' && (
                              <button
                                type="button"
                                onClick={() => handleToggleDir(idx)}
                                title="Toggle sort direction"
                                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                                  dir === 'DESC'
                                    ? 'border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#FBBF24]'
                                    : 'border-[#252C3D] bg-[#0B0E14] text-[#94A0B8] hover:text-[#E6EAF2]'
                                }`}
                              >
                                {dir}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleMoveColumn(idx, -1)}
                              disabled={idx === 0}
                              aria-label={`Move ${colName} up`}
                              className="rounded p-1 text-[#68758E] transition hover:bg-[#252C3D] hover:text-[#E6EAF2] disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveColumn(idx, 1)}
                              disabled={idx === columns.length - 1}
                              aria-label={`Move ${colName} down`}
                              className="rounded p-1 text-[#68758E] transition hover:bg-[#252C3D] hover:text-[#E6EAF2] disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveColumn(idx)}
                              aria-label={`Remove ${colName}`}
                              className="rounded p-1 text-[#68758E] transition hover:bg-red-500/15 hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Add Column picker */}
                {activeTable && availableColumns.length > 0 && (
                  <div className="mt-2.5 flex items-center gap-2 border-t border-[#252C3D] pt-2.5">
                    <select
                      aria-label="Add column to index"
                      value={addColChoice}
                      onChange={(e) => {
                        setAddColChoice(e.target.value);
                        if (e.target.value) handleAddColumn(e.target.value);
                      }}
                      className="min-w-0 flex-1 rounded border border-[#252C3D] bg-[#161B26] px-2.5 py-1.5 font-mono text-[11.5px] text-[#E6EAF2] outline-none focus:border-[#3B82F6]"
                    >
                      <option value="">+ Add column to index...</option>
                      {availableColumns.map((col) => (
                        <option key={col.id} value={col.name}>
                          {col.name} ({col.type})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (availableColumns[0]) handleAddColumn(availableColumns[0].name);
                      }}
                      className="flex items-center gap-1 rounded border border-[#252C3D] bg-[#161B26] px-2.5 py-1.5 text-[11px] font-medium text-[#94A0B8] transition hover:border-[#3B82F6]/50 hover:text-[#E6EAF2]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Index Options */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label
                    htmlFor="idx-wizard-name"
                    className="text-[11px] font-medium text-[#94A0B8]"
                  >
                    Index Name
                  </label>
                  {nameEdited && (
                    <button
                      type="button"
                      onClick={() => {
                        setNameEdited(false);
                        setCustomName('');
                      }}
                      className="flex items-center gap-1 text-[10px] text-[#60A5FA] hover:underline"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      Auto-name
                    </button>
                  )}
                </div>
                <input
                  id="idx-wizard-name"
                  type="text"
                  value={effectiveName}
                  onChange={(e) => {
                    setNameEdited(true);
                    setCustomName(e.target.value);
                  }}
                  placeholder={autoName || 'idx_table_col'}
                  className="w-full rounded-md border border-[#252C3D] bg-[#0B0E14] px-2.5 py-1.5 font-mono text-[11.5px] text-[#E6EAF2] outline-none focus:border-[#3B82F6]"
                />
              </div>

              <div>
                <label
                  htmlFor="idx-wizard-type"
                  className="mb-1 block text-[11px] font-medium text-[#94A0B8]"
                >
                  Index Type
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="idx-wizard-type"
                    value={indexType}
                    onChange={(e) => setIndexType(e.target.value as 'BTREE' | 'HASH' | 'GIN')}
                    className="flex-1 rounded-md border border-[#252C3D] bg-[#0B0E14] px-2.5 py-1.5 font-mono text-[11.5px] text-[#E6EAF2] outline-none focus:border-[#3B82F6]"
                  >
                    <option value="BTREE">BTREE (default)</option>
                    <option value="HASH">HASH (equality)</option>
                    <option value="GIN">GIN (JSON/array)</option>
                  </select>
                  <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-[#252C3D] bg-[#0B0E14] px-2.5 py-1.5 text-[11.5px] text-[#E6EAF2]">
                    <input
                      type="checkbox"
                      checked={unique}
                      onChange={(e) => setUnique(e.target.checked)}
                      className="accent-[#3B82F6]"
                    />
                    Unique
                  </label>
                </div>
              </div>
            </div>

            {/* Partial Index WHERE Clause */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="idx-wizard-where"
                  className="text-[11px] font-medium text-[#94A0B8]"
                >
                  Partial Filter <span className="font-mono text-[#68758E]">WHERE</span> (optional)
                </label>
                {!supportsPartial && (
                  <span className="text-[10px] text-[#F59E0B]">
                    Omitted in {dialect.toUpperCase()} DDL
                  </span>
                )}
              </div>
              <input
                id="idx-wizard-where"
                type="text"
                value={whereClause}
                onChange={(e) => setWhereClause(e.target.value)}
                placeholder="e.g. status = 'active' AND deleted_at IS NULL"
                className="w-full rounded-md border border-[#252C3D] bg-[#0B0E14] px-2.5 py-1.5 font-mono text-[11.5px] text-[#E6EAF2] outline-none focus:border-[#3B82F6]"
              />
            </div>

            {/* Optimization Hints */}
            <div className="space-y-1.5">
              {hints.map((hint, idx) => (
                <div
                  key={`${hint.title}-${idx}`}
                  className={`flex items-start gap-2 rounded-md border px-3 py-2 text-[11px] ${
                    hint.severity === 'good'
                      ? 'border-[#10B981]/30 bg-[#10B981]/10 text-[#A7F3D0]'
                      : hint.severity === 'warning'
                        ? 'border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FDE68A]'
                        : 'border-[#3B82F6]/30 bg-[#3B82F6]/10 text-[#BFDBFE]'
                  }`}
                >
                  {hint.severity === 'good' ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  ) : hint.severity === 'warning' ? (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F59E0B]" />
                  ) : (
                    <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#60A5FA]" />
                  )}
                  <div>
                    <div className="font-semibold">{hint.title}</div>
                    <div className="opacity-85">{hint.detail}</div>
                  </div>
                </div>
              ))}
            </div>

            {/* Live DDL Preview */}
            <div>
              <div className="mb-1 text-[11px] font-medium uppercase tracking-wider text-[#94A0B8]">
                Generated SQL Preview ({dialect.toUpperCase()})
              </div>
              <div className="overflow-x-auto rounded-md border border-[#252C3D] bg-[#0B0E14] px-3 py-2.5">
                <SqlHighlight code={previewSql} showLineNumbers={false} />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#252C3D] bg-[#161B26] px-5 py-3">
          <div className="text-[11px] text-[#68758E]">
            {activeTable ? (
              <span>
                Table <span className="font-mono text-[#E6EAF2]">{activeTable.name}</span> currently has{' '}
                {activeTable.indexes.length} index(es)
              </span>
            ) : (
              'Select a table to continue'
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#252C3D] bg-[#11151E] px-3.5 py-1.5 text-[12px] font-medium text-[#94A0B8] transition hover:text-[#E6EAF2]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCreate}
              disabled={!activeTable || columns.length === 0 || hasNameCollision}
              className="flex items-center gap-1.5 rounded-md bg-[#3B82F6] px-4 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[#2563EB] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Layers className="h-3.5 w-3.5" />
              Create Index
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
