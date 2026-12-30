import React, { useMemo, useState } from 'react';
import {
  Camera,
  Copy,
  Download,
  AlertTriangle,
  CheckCircle2,
  Trash2,
  GitCompareArrows,
  RotateCcw,
} from 'lucide-react';
import type { CanonicalSchema, SchemaSnapshot, SqlDialect } from '../types/schema';
import { computeSchemaDiff } from '../utils/schemaDiff';
import { copyToClipboard, downloadTextFile } from '../utils/download';
import { SqlHighlight } from './SqlHighlight';

interface DiffMigrationsViewProps {
  schema: CanonicalSchema;
  dialect: SqlDialect;
  snapshots: SchemaSnapshot[];
  onSaveSnapshot: (label: string) => void;
  onDeleteSnapshot: (id: string) => void;
  onRestoreSnapshot?: (snapshot: SchemaSnapshot) => void;
  canEditSchema?: boolean;
  onNotify: (title: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const DiffMigrationsView: React.FC<DiffMigrationsViewProps> = ({
  schema,
  dialect,
  snapshots,
  onSaveSnapshot,
  onDeleteSnapshot,
  onRestoreSnapshot,
  canEditSchema = true,
  onNotify,
}) => {
  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string>(
    snapshots[0]?.id || ''
  );
  const [label, setLabel] = useState(`v${snapshots.length + 1}.0 baseline`);
  const [scriptTab, setScriptTab] = useState<'up' | 'down'>('up');
  const [destructiveAck, setDestructiveAck] = useState(false);
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);

  const baseline =
    snapshots.find((s) => s.id === selectedSnapshotId) || snapshots[0] || null;

  const diff = useMemo(
    () => (baseline ? computeSchemaDiff(baseline.schema, schema, dialect) : null),
    [baseline, schema, dialect]
  );

  const handleCreateSnapshot = () => {
    const clean = label.trim() || `Snapshot ${snapshots.length + 1}`;
    onSaveSnapshot(clean);
    setLabel(`v${snapshots.length + 2}.0 baseline`);
    onNotify(`Saved snapshot "${clean}"`, 'success');
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-[#0B0E14]">
      {/* Header */}
      <div className="px-5 py-3 bg-[#11151E] border-b border-[#252C3D] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[#E6EAF2] flex items-center gap-2">
            <GitCompareArrows className="w-4 h-4 text-[#60A5FA]" />
            Schema Diff & Migration Generator
          </h1>
          <p className="text-[11px] text-[#94A0B8] mt-0.5">
            Capture a baseline snapshot, edit tables visually, then generate reversible UP and DOWN migrations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            aria-label="Snapshot label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Snapshot label..."
            className="w-44 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1.5 text-xs text-[#E6EAF2] outline-none"
          />
          <button
            type="button"
            onClick={handleCreateSnapshot}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded transition-colors whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            Save Snapshot
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
        {/* Left snapshot list */}
        <aside className="w-full md:w-[240px] max-h-48 md:max-h-none shrink-0 border-b md:border-b-0 md:border-r border-[#252C3D] bg-[#11151E]/60 p-3 overflow-y-auto flex flex-col gap-2">
          <div className="text-[11px] font-semibold text-[#94A0B8]">
            Baselines ({snapshots.length})
          </div>
          {snapshots.length === 0 ? (
            <p className="text-[11px] text-[#68758E] py-4 leading-relaxed">
              No snapshots saved yet. Click Save Snapshot to store the current schema as a comparison baseline.
            </p>
          ) : (
            snapshots.map((snap) => {
              const active = baseline?.id === snap.id;
              return (
                <div
                  key={snap.id}
                  onClick={() => setSelectedSnapshotId(snap.id)}
                  className={`p-2.5 rounded-md border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1D2432] border-[#3B82F6]/60'
                      : 'bg-[#161B26] border-[#252C3D] hover:border-[#323B52]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#E6EAF2] truncate">
                      {snap.label}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteSnapshot(snap.id);
                      }}
                      aria-label={`Delete snapshot ${snap.label}`}
                      className="text-[#68758E] hover:text-[#EF4444]"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-[#68758E]">
                    {snap.schema.tables.length} tables ·{' '}
                    {new Date(snap.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
              );
            })
          )}
        </aside>

        {/* Right diff + SQL scripts */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {!baseline || !diff ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <Camera className="w-8 h-8 text-[#475569] mb-3" />
              <h2 className="text-sm font-semibold text-[#E6EAF2]">Save a baseline first</h2>
              <p className="text-xs text-[#94A0B8] mt-1 max-w-sm">
                Save a snapshot of your current schema. Any future table, column, or foreign key edits will appear here with generated ALTER TABLE migration SQL.
              </p>
              <button
                type="button"
                onClick={handleCreateSnapshot}
                className="mt-4 px-4 py-2 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded"
              >
                Save Baseline Snapshot
              </button>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0 overflow-y-auto p-5 gap-4">
              {/* Summary strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-[#94A0B8] pb-3 border-b border-[#252C3D]">
                <div className="flex flex-wrap items-center gap-4">
                  <span>
                    Comparing <strong className="text-[#E6EAF2]">{baseline.label}</strong> → Current ({dialect})
                  </span>
                  <span className="text-[#10B981] tabular-nums">
                    +{diff.summary.tablesAdded} tables, +{diff.summary.columnsAdded} cols
                  </span>
                  <span className="text-[#F59E0B] tabular-nums">
                    ~{diff.summary.columnsModified} modified
                  </span>
                  <span className="text-[#EF4444] tabular-nums">
                    -{diff.summary.tablesRemoved} tables, -{diff.summary.columnsRemoved} cols
                  </span>
                </div>
                {onRestoreSnapshot && (
                  confirmRestoreId === baseline.id ? (
                    <div className="flex items-center gap-2 px-2.5 py-1 rounded bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[11px] font-sans">
                      <span className="text-[#FDE68A]">Restore &ldquo;{baseline.label}&rdquo;? (Saves backup first)</span>
                      <button
                        type="button"
                        onClick={() => {
                          onRestoreSnapshot(baseline);
                          setConfirmRestoreId(null);
                        }}
                        className="font-semibold text-[#F59E0B] hover:underline cursor-pointer"
                      >
                        Confirm Restore
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRestoreId(null)}
                        className="text-[#94A0B8] hover:text-[#E6EAF2] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!canEditSchema}
                      onClick={() => setConfirmRestoreId(baseline.id)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#161B26] border border-[#252C3D] hover:border-[#F59E0B] text-[11px] font-sans font-medium text-[#E6EAF2] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <RotateCcw className="w-3 h-3 text-[#F59E0B]" />
                      Restore Baseline
                    </button>
                  )
                )}
              </div>

              {/* Destructive warning */}
              {diff.hasDestructiveChanges && (
                <div className="p-3 rounded-md bg-[#EF4444]/10 border border-[#EF4444]/40 flex flex-col gap-2">
                  <div className="flex items-start gap-2 text-xs text-[#FECACA]">
                    <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Destructive migration detected</p>
                      <ul className="mt-1 list-disc list-inside text-[11px] text-[#FCA5A5]">
                        {diff.destructiveReasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-[#FECACA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={destructiveAck}
                      onChange={(e) => setDestructiveAck(e.target.checked)}
                      className="accent-[#EF4444]"
                    />
                    I understand these DROP operations may permanently remove data.
                  </label>
                </div>
              )}

              {/* Visual diff list */}
              {!diff.hasChanges ? (
                <div className="p-4 rounded-md bg-[#161B26] border border-[#252C3D] flex items-center gap-2 text-xs text-[#10B981]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Schema matches baseline snapshot with no differences.</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {diff.tableDiffs.map((td) => (
                    <div
                      key={`${td.status}-${td.tableName}`}
                      className="p-3 rounded-md bg-[#161B26] border border-[#252C3D]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#E6EAF2]">
                          {td.tableName}
                        </span>
                        <span
                          className={`font-mono text-[10px] font-semibold uppercase ${
                            td.status === 'added'
                              ? 'text-[#10B981]'
                              : td.status === 'removed'
                                ? 'text-[#EF4444]'
                                : 'text-[#F59E0B]'
                          }`}
                        >
                          {td.status}
                        </span>
                      </div>
                      {td.columnDiffs.length > 0 && (
                        <div className="mt-2 flex flex-col gap-1">
                          {td.columnDiffs.map((cd) => (
                            <div
                              key={`${cd.status}-${cd.columnName}`}
                              className="font-mono text-[11px] flex items-center gap-2 text-[#C5CEE0]"
                            >
                              <span
                                className={
                                  cd.status === 'added'
                                    ? 'text-[#10B981]'
                                    : cd.status === 'removed'
                                      ? 'text-[#EF4444]'
                                      : 'text-[#F59E0B]'
                                }
                              >
                                {cd.status === 'added' ? '+' : cd.status === 'removed' ? '-' : '~'}
                              </span>
                              <span>{cd.columnName}</span>
                              <span className="text-[#68758E] text-[10px] truncate">
                                {cd.changes.join(', ')}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* UP / DOWN SQL Scripts */}
              <div className="flex-1 min-h-[240px] flex flex-col rounded-lg border border-[#252C3D] overflow-hidden bg-[#0D1118]">
                <div className="h-9 px-3 bg-[#11151E] border-b border-[#252C3D] flex items-center justify-between">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setScriptTab('up')}
                      className={`px-2.5 py-1 text-xs font-medium rounded ${
                        scriptTab === 'up'
                          ? 'bg-[#1D2432] text-[#E6EAF2]'
                          : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                      }`}
                    >
                      UP Migration
                    </button>
                    <button
                      type="button"
                      onClick={() => setScriptTab('down')}
                      className={`px-2.5 py-1 text-xs font-medium rounded ${
                        scriptTab === 'down'
                          ? 'bg-[#1D2432] text-[#E6EAF2]'
                          : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                      }`}
                    >
                      DOWN Rollback
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const content = scriptTab === 'up' ? diff.upSql : diff.downSql;
                        const ok = await copyToClipboard(content);
                        onNotify(ok ? `${scriptTab.toUpperCase()} SQL copied` : 'Copy failed', ok ? 'success' : 'error');
                      }}
                      className="flex items-center gap-1 px-2 py-1 text-[11px] text-[#C5CEE0] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded"
                    >
                      <Copy className="w-3 h-3" />
                      Copy
                    </button>
                    <button
                      type="button"
                      disabled={diff.hasDestructiveChanges && scriptTab === 'up' && !destructiveAck}
                      onClick={() => {
                        const content = scriptTab === 'up' ? diff.upSql : diff.downSql;
                        downloadTextFile(
                          `migration_${scriptTab}_${dialect}.sql`,
                          content
                        );
                        onNotify(`Downloaded migration_${scriptTab}_${dialect}.sql`, 'success');
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 rounded"
                    >
                      <Download className="w-3 h-3" />
                      Download .sql
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-auto p-3">
                  <SqlHighlight
                    code={scriptTab === 'up' ? diff.upSql : diff.downSql}
                    language="sql"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
