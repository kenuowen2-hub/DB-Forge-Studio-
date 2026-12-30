import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Dices,
  RefreshCw,
  AlertTriangle,
  Check,
  Link2,
  RotateCcw,
  Copy,
  Table2,
  Code2,
  Sparkles,
  Plus,
} from 'lucide-react';
import type { CanonicalSchema, RowRecord, SchemaTable, SqlDialect } from '../types/schema';
import {
  FAKER_LOCALES,
  FAKER_RULES,
  buildDefaultColumnConfigs,
  buildInsertSql,
  generateSeedRows,
  type ColumnSeedConfig,
  type FakerLocaleId,
  type FakerRuleId,
} from '../utils/seedGenerator';
import { SqlHighlight } from './SqlHighlight';

interface SeedGeneratorModalProps {
  open: boolean;
  schema: CanonicalSchema;
  dialect: SqlDialect;
  table: SchemaTable;
  sampleRows: Record<string, RowRecord[]>;
  onClose: () => void;
  onCommit: (rows: RowRecord[], mode: 'append' | 'replace', meta: { seed: number; locale: FakerLocaleId }) => void;
  onSeedParent?: (parentTableName: string, rows: RowRecord[]) => void;
}

const PRESET_COUNTS = [10, 25, 50, 100];
const RULE_GROUPS = [
  'Keys & Relations',
  'Person & Internet',
  'Company & Finance',
  'Location',
  'Dates',
  'Values & Text',
] as const;

export const SeedGeneratorModal: React.FC<SeedGeneratorModalProps> = ({
  open,
  schema,
  dialect,
  table,
  sampleRows,
  onClose,
  onCommit,
  onSeedParent,
}) => {
  const [count, setCount] = useState(15);
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [locale, setLocale] = useState<FakerLocaleId>('en');
  const [seed, setSeed] = useState<number>(() => Math.floor(10000 + Math.random() * 89999));
  const [previewTab, setPreviewTab] = useState<'table' | 'sql'>('table');
  const [copiedSql, setCopiedSql] = useState(false);
  const [columnConfigs, setColumnConfigs] = useState<Record<string, ColumnSeedConfig>>(() =>
    buildDefaultColumnConfigs(schema, table)
  );

  useEffect(() => {
    setColumnConfigs(buildDefaultColumnConfigs(schema, table));
  }, [table.id, schema.tables.length, schema.foreignKeys.length]);

  const fkByColumn = useMemo(() => {
    const map = new Map<string, { targetTable: string; targetColumn: string; parentCount: number }>();
    for (const fk of schema.foreignKeys) {
      if (fk.sourceTableId === table.id) {
        const tgt = schema.tables.find((t) => t.id === fk.targetTableId);
        map.set(fk.sourceColumn, {
          targetTable: tgt?.name || '?',
          targetColumn: fk.targetColumn,
          parentCount: tgt ? (sampleRows[tgt.name] || []).length : 0,
        });
      }
    }
    return map;
  }, [schema.foreignKeys, schema.tables, table.id, sampleRows]);

  const preview = useMemo(() => {
    if (!open) return null;
    return generateSeedRows(schema, table, sampleRows, count, {
      mode,
      seed,
      locale,
      columnConfigs,
    });
  }, [open, schema, table, sampleRows, count, mode, seed, locale, columnConfigs]);

  const sqlPreview = useMemo(() => {
    if (!preview || previewTab !== 'sql') return '';
    return buildInsertSql(dialect, table, preview.rows);
  }, [preview, previewTab, dialect, table]);

  if (!open || !preview) return null;

  const existingCount = (sampleRows[table.name] || []).length;

  const updateColConfig = (colName: string, patch: Partial<ColumnSeedConfig>) => {
    setColumnConfigs((prev) => ({
      ...prev,
      [colName]: {
        ...(prev[colName] || { rule: 'lorem_word', nullPercent: 0 }),
        ...patch,
      },
    }));
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(buildInsertSql(dialect, table, preview.rows));
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 1600);
    } catch {
      // Clipboard may be blocked in headless frames
    }
  };

  const handleSeedMissingParent = (parentName: string) => {
    const parentTable = schema.tables.find((t) => t.name === parentName);
    if (!parentTable || !onSeedParent) return;
    const parentGen = generateSeedRows(schema, parentTable, sampleRows, 5, {
      mode: 'append',
      seed: seed + 17,
      locale,
    });
    onSeedParent(parentName, parentGen.rows);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Mock data generator for ${table.name}`}
        className="w-full max-w-[1160px] max-h-[88vh] bg-[#11151E] border border-[#252C3D] rounded-lg shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#252C3D] flex items-center justify-between gap-3 shrink-0 bg-[#0F131C]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-[#10B981]/15 border border-[#10B981]/30 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#34D399]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#E6EAF2] truncate">
                Mock Data Generator — <span className="font-mono text-[#60A5FA]">{table.name}</span>
              </h2>
              <p className="text-[11px] text-[#94A0B8] truncate">
                Faker.js rule engine with deterministic seeding, localized names/emails/dates, and foreign key integrity.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close mock data generator"
            className="p-1.5 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Global Controls */}
        <div className="px-4 py-2.5 border-b border-[#252C3D] bg-[#11151E] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            {/* Row Count */}
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-[#94A0B8]">Rows</span>
              <div className="flex items-center bg-[#161B26] border border-[#252C3D] rounded p-0.5">
                {PRESET_COUNTS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCount(preset)}
                    className={`px-2 py-0.5 text-[11px] font-mono rounded transition-colors ${
                      count === preset
                        ? 'bg-[#3B82F6] text-white font-semibold'
                        : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <input
                type="number"
                aria-label="Seed row count"
                min={1}
                max={500}
                value={count}
                onChange={(e) => setCount(Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
                className="w-16 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 font-mono text-[11px] text-[#E6EAF2] outline-none tabular-nums"
              />
            </div>

            {/* Locale */}
            <div className="flex items-center gap-1.5">
              <label htmlFor="faker-locale-select" className="text-[11px] text-[#94A0B8]">
                Locale
              </label>
              <select
                id="faker-locale-select"
                aria-label="Faker locale"
                value={locale}
                onChange={(e) => setLocale(e.target.value as FakerLocaleId)}
                className="bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 text-[11px] text-[#E6EAF2] outline-none"
              >
                {FAKER_LOCALES.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Deterministic Seed */}
            <div className="flex items-center gap-1.5">
              <label htmlFor="faker-seed-input" className="text-[11px] text-[#94A0B8]">
                Seed
              </label>
              <input
                id="faker-seed-input"
                type="number"
                aria-label="Deterministic Faker seed"
                value={seed}
                onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                className="w-20 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 font-mono text-[11px] text-[#E6EAF2] outline-none tabular-nums"
              />
              <button
                type="button"
                title="Randomize seed"
                aria-label="Randomize seed"
                onClick={() => setSeed(Math.floor(10000 + Math.random() * 89999))}
                className="p-1.5 text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6] rounded transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-[#C5CEE0]">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="seed-mode"
                checked={mode === 'append'}
                onChange={() => setMode('append')}
                className="accent-[#10B981]"
              />
              Append ({existingCount})
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="seed-mode"
                checked={mode === 'replace'}
                onChange={() => setMode('replace')}
                className="accent-[#F59E0B]"
              />
              Replace
            </label>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
          {/* Missing FK parent warnings */}
          {preview.warnings.length > 0 && (
            <div className="p-2.5 rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-1 min-w-0">
                {preview.warnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-2 text-[11px] text-[#FCD34D]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
              {onSeedParent && preview.missingParentTables.length > 0 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {preview.missingParentTables.map((parentName) => (
                    <button
                      key={parentName}
                      type="button"
                      onClick={() => handleSeedMissingParent(parentName)}
                      className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0B0E14] bg-[#F59E0B] hover:bg-[#FBBF24] rounded transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      Seed {parentName} (+5)
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Column Rule Mapper */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#C5CEE0]">
                <Dices className="w-3.5 h-3.5 text-[#34D399]" />
                Column Faker.js Rules ({table.columns.length})
              </div>
              <button
                type="button"
                onClick={() => setColumnConfigs(buildDefaultColumnConfigs(schema, table))}
                className="flex items-center gap-1 px-2 py-0.5 text-[11px] text-[#94A0B8] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Reset rules
              </button>
            </div>

            <div className="border border-[#252C3D] rounded bg-[#0B0E14] overflow-x-auto">
              <table className="w-full border-collapse text-[11px]">
                <thead className="bg-[#161B26] border-b border-[#252C3D] text-[#94A0B8]">
                  <tr>
                    <th className="px-3 py-1.5 text-left font-medium w-[190px]">Column</th>
                    <th className="px-3 py-1.5 text-left font-medium w-[235px]">Faker.js Rule</th>
                    <th className="px-3 py-1.5 text-left font-medium">Parameters / Constraint</th>
                    <th className="px-3 py-1.5 text-right font-medium w-[92px]">Null %</th>
                  </tr>
                </thead>
                <tbody>
                  {table.columns.map((col) => {
                    const cfg = columnConfigs[col.name] || { rule: 'lorem_word' as FakerRuleId, nullPercent: 0 };
                    const fkInfo = fkByColumn.get(col.name);
                    const enumDef = col.enumName
                      ? schema.enums.find((e) => e.name === col.enumName)
                      : undefined;
                    const nullable = !col.primaryKey && !col.notNull;

                    return (
                      <tr
                        key={col.id}
                        className="border-b border-[#252C3D]/50 last:border-b-0 hover:bg-[#161B26]/45"
                      >
                        {/* Column meta */}
                        <td className="px-3 py-1.5 font-mono whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[#E6EAF2] font-semibold">{col.name}</span>
                            <span className="text-[10px] text-[#68758E]">{col.type}</span>
                            {col.primaryKey && (
                              <span className="text-[9px] font-bold text-[#34D399] uppercase">PK</span>
                            )}
                            {fkInfo && (
                              <span className="text-[9px] font-bold text-[#F59E0B] uppercase flex items-center gap-0.5">
                                <Link2 className="w-2.5 h-2.5" />
                                FK
                              </span>
                            )}
                            {!col.primaryKey && col.unique && (
                              <span className="text-[9px] font-bold text-[#60A5FA] uppercase">UQ</span>
                            )}
                          </div>
                        </td>

                        {/* Rule picker */}
                        <td className="px-3 py-1.5">
                          <select
                            aria-label={`Faker rule for ${col.name}`}
                            value={cfg.rule}
                            onChange={(e) => {
                              const nextRule = e.target.value as FakerRuleId;
                              updateColConfig(col.name, {
                                rule: nextRule,
                                ...(nextRule === 'date_recent' && !cfg.dateDays ? { dateDays: 180 } : {}),
                                ...(nextRule === 'date_between'
                                  ? { dateFrom: cfg.dateFrom || '2025-01-01', dateTo: cfg.dateTo || '2026-12-29' }
                                  : {}),
                                ...((nextRule === 'number_int' || nextRule === 'number_float' || nextRule === 'finance_amount' || nextRule === 'commerce_price')
                                  ? { min: cfg.min ?? 0, max: cfg.max ?? (nextRule === 'commerce_price' ? 450 : 5000) }
                                  : {}),
                              });
                            }}
                            className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 font-mono text-[11px] text-[#E6EAF2] outline-none"
                          >
                            {RULE_GROUPS.map((groupName) => {
                              const items = FAKER_RULES.filter((r) => {
                                if (r.group !== groupName) return false;
                                if (r.id === 'fk_reference' && !fkInfo) return false;
                                if (r.id === 'enum_value' && (!enumDef || enumDef.values.length === 0)) return false;
                                return true;
                              });
                              if (items.length === 0) return null;
                              return (
                                <optgroup key={groupName} label={groupName}>
                                  {items.map((r) => (
                                    <option key={r.id} value={r.id}>
                                      {r.label}
                                    </option>
                                  ))}
                                </optgroup>
                              );
                            })}
                          </select>
                        </td>

                        {/* Context-sensitive options */}
                        <td className="px-3 py-1.5">
                          {cfg.rule === 'fk_reference' && fkInfo ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className={`font-mono text-[10.5px] ${fkInfo.parentCount === 0 ? 'text-[#FCD34D]' : 'text-[#94A0B8]'}`}>
                                {fkInfo.targetTable}.{fkInfo.targetColumn} ({fkInfo.parentCount} rows)
                              </span>
                              <select
                                aria-label={`Foreign key strategy for ${col.name}`}
                                value={cfg.fkStrategy ?? 'random'}
                                onChange={(e) =>
                                  updateColConfig(col.name, {
                                    fkStrategy: e.target.value as 'random' | 'round_robin',
                                  })
                                }
                                className="bg-[#161B26] border border-[#252C3D] rounded px-1.5 py-0.5 text-[10.5px] text-[#E6EAF2] outline-none"
                              >
                                <option value="random">Random pick</option>
                                <option value="round_robin">Round-robin</option>
                              </select>
                            </div>
                          ) : cfg.rule === 'enum_value' && enumDef ? (
                            <span className="font-mono text-[10.5px] text-[#94A0B8]">
                              {enumDef.values.join(' · ')}
                            </span>
                          ) : cfg.rule === 'auto_increment' ? (
                            <span className="font-mono text-[10.5px] text-[#68758E]">
                              Continues after max existing ID
                            </span>
                          ) : cfg.rule === 'number_int' ||
                            cfg.rule === 'number_float' ||
                            cfg.rule === 'finance_amount' ||
                            cfg.rule === 'commerce_price' ? (
                            <div className="flex items-center gap-1.5 font-mono">
                              <span className="text-[10px] text-[#68758E]">min</span>
                              <input
                                type="number"
                                aria-label={`Minimum value for ${col.name}`}
                                value={cfg.min ?? 0}
                                onChange={(e) => updateColConfig(col.name, { min: Number(e.target.value) })}
                                className="w-20 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-1.5 py-0.5 text-[11px] text-[#E6EAF2] outline-none tabular-nums"
                              />
                              <span className="text-[10px] text-[#68758E]">max</span>
                              <input
                                type="number"
                                aria-label={`Maximum value for ${col.name}`}
                                value={cfg.max ?? 1000}
                                onChange={(e) => updateColConfig(col.name, { max: Number(e.target.value) })}
                                className="w-20 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-1.5 py-0.5 text-[11px] text-[#E6EAF2] outline-none tabular-nums"
                              />
                              {col.checkConstraint && (
                                <span className="text-[10px] text-[#34D399] truncate max-w-[130px]">
                                  {col.checkConstraint}
                                </span>
                              )}
                            </div>
                          ) : cfg.rule === 'date_recent' ? (
                            <div className="flex items-center gap-1.5 font-mono">
                              <span className="text-[10px] text-[#68758E]">Last</span>
                              <input
                                type="number"
                                aria-label={`Recent days for ${col.name}`}
                                min={1}
                                max={3650}
                                value={cfg.dateDays ?? 180}
                                onChange={(e) =>
                                  updateColConfig(col.name, {
                                    dateDays: Math.max(1, Math.min(3650, Number(e.target.value) || 30)),
                                  })
                                }
                                className="w-16 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-1.5 py-0.5 text-[11px] text-[#E6EAF2] outline-none tabular-nums"
                              />
                              <span className="text-[10px] text-[#68758E]">days</span>
                            </div>
                          ) : cfg.rule === 'date_between' ? (
                            <div className="flex items-center gap-1.5 font-mono">
                              <input
                                type="date"
                                aria-label={`Start date for ${col.name}`}
                                value={cfg.dateFrom || '2025-01-01'}
                                onChange={(e) => updateColConfig(col.name, { dateFrom: e.target.value })}
                                className="bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-1.5 py-0.5 text-[10.5px] text-[#E6EAF2] outline-none"
                              />
                              <span className="text-[10px] text-[#68758E]">to</span>
                              <input
                                type="date"
                                aria-label={`End date for ${col.name}`}
                                value={cfg.dateTo || '2026-12-29'}
                                onChange={(e) => updateColConfig(col.name, { dateTo: e.target.value })}
                                className="bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-1.5 py-0.5 text-[10.5px] text-[#E6EAF2] outline-none"
                              />
                            </div>
                          ) : cfg.rule === 'constant' ? (
                            <input
                              type="text"
                              aria-label={`Constant value for ${col.name}`}
                              placeholder="Fixed value or NULL"
                              value={cfg.constantValue ?? ''}
                              onChange={(e) => updateColConfig(col.name, { constantValue: e.target.value })}
                              className="w-48 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-0.5 font-mono text-[11px] text-[#E6EAF2] outline-none"
                            />
                          ) : (
                            <span className="text-[10.5px] text-[#68758E] font-mono">
                              {cfg.rule === 'internet_email'
                                ? 'Correlated with row name'
                                : cfg.rule === 'person_fullName'
                                ? 'Localized full name'
                                : col.checkConstraint || 'Automatic'}
                            </span>
                          )}
                        </td>

                        {/* Nullable % */}
                        <td className="px-3 py-1.5 text-right">
                          {nullable ? (
                            <div className="inline-flex items-center gap-1 font-mono">
                              <input
                                type="number"
                                aria-label={`Null percent for ${col.name}`}
                                min={0}
                                max={80}
                                step={5}
                                value={cfg.nullPercent}
                                onChange={(e) =>
                                  updateColConfig(col.name, {
                                    nullPercent: Math.max(0, Math.min(80, Number(e.target.value) || 0)),
                                  })
                                }
                                className="w-12 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-1.5 py-0.5 text-right text-[11px] text-[#E6EAF2] outline-none tabular-nums"
                              />
                              <span className="text-[10px] text-[#68758E]">%</span>
                            </div>
                          ) : (
                            <span className="text-[10px] font-mono text-[#68758E]">NN</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Live Preview Tabs */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-[#161B26] border border-[#252C3D] rounded p-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewTab('table')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                    previewTab === 'table'
                      ? 'bg-[#252C3D] text-[#E6EAF2]'
                      : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                  }`}
                >
                  <Table2 className="w-3 h-3" />
                  Preview ({Math.min(8, preview.rows.length)} of {preview.rows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab('sql')}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                    previewTab === 'sql'
                      ? 'bg-[#252C3D] text-[#E6EAF2]'
                      : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                  }`}
                >
                  <Code2 className="w-3 h-3" />
                  SQL INSERTs ({dialect})
                </button>
              </div>
              {previewTab === 'sql' && (
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="flex items-center gap-1 px-2.5 py-1 text-[11px] text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded transition-colors"
                >
                  {copiedSql ? <Check className="w-3 h-3 text-[#10B981]" /> : <Copy className="w-3 h-3" />}
                  {copiedSql ? 'Copied' : 'Copy SQL'}
                </button>
              )}
            </div>

            {previewTab === 'table' ? (
              <div className="overflow-x-auto border border-[#252C3D] rounded bg-[#0B0E14]">
                <table className="w-full border-collapse font-mono text-[11px]">
                  <thead className="bg-[#161B26] border-b border-[#252C3D] text-[#94A0B8]">
                    <tr>
                      <th className="px-2.5 py-1.5 text-right font-medium w-8">#</th>
                      {table.columns.map((col) => (
                        <th key={col.id} className="px-2.5 py-1.5 text-left font-medium whitespace-nowrap">
                          {col.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.slice(0, 8).map((r, idx) => (
                      <tr key={idx} className="border-b border-[#252C3D]/50 last:border-b-0">
                        <td className="px-2.5 py-1.5 text-right text-[#68758E] tabular-nums">
                          {idx + 1}
                        </td>
                        {table.columns.map((col) => {
                          const val = r[col.name];
                          return (
                            <td
                              key={col.id}
                              className="px-2.5 py-1.5 whitespace-nowrap max-w-[165px] truncate text-[#E6EAF2]"
                            >
                              {val === null || val === undefined ? (
                                <span className="text-[#68758E] italic">NULL</span>
                              ) : typeof val === 'boolean' ? (
                                <span className={val ? 'text-[#10B981]' : 'text-[#F59E0B]'}>
                                  {String(val)}
                                </span>
                              ) : typeof val === 'number' ? (
                                <span className="text-[#C4B5FD] tabular-nums">{val}</span>
                              ) : (
                                String(val)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="max-h-56 overflow-auto border border-[#252C3D] rounded bg-[#0B0E14] p-2.5">
                <SqlHighlight code={sqlPreview} language="sql" showLineNumbers />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[#252C3D] bg-[#0F131C] flex items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-[#94A0B8] font-mono">
            {mode === 'replace'
              ? `Replaces ${existingCount} existing row(s) in ${table.name} · seed #${preview.seedUsed}`
              : `Appends to ${existingCount} existing row(s) in ${table.name} · seed #${preview.seedUsed}`}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onCommit(preview.rows, mode, { seed: preview.seedUsed, locale });
                onClose();
              }}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#10B981] hover:bg-[#059669] rounded transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              Insert {preview.rows.length} Row(s)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
