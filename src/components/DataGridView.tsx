import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Trash2,
  Download,
  ArrowUp,
  ArrowDown,
  Check,
  Undo2,
  Code2,
  Upload,
  Dices,
  FileSpreadsheet,
  FileJson,
  Printer,
  Shield,
} from 'lucide-react';
import { quoteIdent } from '../compilers/sqlCompiler';
import type { CanonicalSchema, RowRecord, SqlDialect } from '../types/schema';
import {
  downloadExcelRows,
  downloadPrintableTablePdf,
  downloadTextFile,
} from '../utils/download';
import { buildSafeCsv } from '../utils/securityHelpers';
import { SqlHighlight } from './SqlHighlight';
import { DataImportModal } from './DataImportModal';
import { SeedGeneratorModal } from './SeedGeneratorModal';

interface DataGridViewProps {
  schema: CanonicalSchema;
  dialect: SqlDialect;
  sampleRows: Record<string, RowRecord[]>;
  onUpdateRows: (next: Record<string, RowRecord[]>) => void;
  onNotify: (title: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onLog: (level: 'info' | 'success' | 'warning' | 'error', message: string) => void;
  seedOpenRequest?: number;
  canEditRows?: boolean;
}

interface PendingOp {
  id: string;
  kind: 'INSERT' | 'UPDATE' | 'DELETE';
  rowIndex: number;
  column?: string;
  value?: string | number | boolean | null;
  newRow?: RowRecord;
  sql: string;
}

function sqlVal(v: unknown): string {
  if (v === null || v === undefined || v === '') return 'NULL';
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}

export const DataGridView: React.FC<DataGridViewProps> = ({
  schema,
  dialect,
  sampleRows,
  onUpdateRows,
  onNotify,
  onLog,
  seedOpenRequest = 0,
  canEditRows = true,
}) => {
  const [tableName, setTableName] = useState(schema.tables[0]?.name || '');
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [pendingOps, setPendingOps] = useState<PendingOp[]>([]);
  const [editingCell, setEditingCell] = useState<{ rowIdx: number; col: string } | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [seedOpen, setSeedOpen] = useState(false);

  React.useEffect(() => {
    if (seedOpenRequest > 0) setSeedOpen(true);
  }, [seedOpenRequest]);

  const activeTable =
    schema.tables.find((t) => t.name === tableName) || schema.tables[0] || null;
  const rows = activeTable ? sampleRows[activeTable.name] || [] : [];
  const pkCol = activeTable?.columns.find((c) => c.primaryKey)?.name || activeTable?.columns[0]?.name || 'id';

  const displayedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let indexed = rows.map((row, origIdx) => ({ row, origIdx }));
    if (q) {
      indexed = indexed.filter(({ row }) =>
        Object.values(row).some((v) => String(v ?? '').toLowerCase().includes(q))
      );
    }
    if (sortCol) {
      indexed = [...indexed].sort((a, b) => {
        const av = a.row[sortCol];
        const bv = b.row[sortCol];
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av ?? '').localeCompare(String(bv ?? ''));
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }
    return indexed;
  }, [rows, search, sortCol, sortDir]);

  const stagedSql = useMemo(
    () => pendingOps.map((o) => o.sql).join('\n'),
    [pendingOps]
  );

  if (!activeTable) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#0B0E14] text-xs text-[#68758E]">
        Create a table in the Schema Designer to inspect rows in the Data Grid.
      </div>
    );
  }

  const q = (n: string) => quoteIdent(n, dialect);

  const stageUpdate = (origIdx: number, col: string, rawDraft: string) => {
    const colDef = activeTable.columns.find((c) => c.name === col);
    let parsed: string | number | boolean | null = rawDraft;
    if (rawDraft === '' || rawDraft.toUpperCase() === 'NULL') parsed = null;
    else if (colDef?.type === 'BOOLEAN') parsed = rawDraft.toLowerCase() === 'true' || rawDraft === '1';
    else if (colDef?.type === 'INT' || colDef?.type === 'BIGINT' || colDef?.type === 'DECIMAL') {
      const n = Number(rawDraft);
      parsed = Number.isNaN(n) ? rawDraft : n;
    }

    const row = rows[origIdx];
    const pkVal = row[pkCol];
    const sql = `UPDATE ${q(activeTable.name)} SET ${q(col)} = ${sqlVal(parsed)} WHERE ${q(pkCol)} = ${sqlVal(pkVal)};`;
    setPendingOps((prev) => [
      ...prev,
      { id: `${Date.now()}_${Math.random()}`, kind: 'UPDATE', rowIndex: origIdx, column: col, value: parsed, sql },
    ]);
    setEditingCell(null);
  };

  const stageInsert = () => {
    const newRow: RowRecord = {};
    for (const c of activeTable.columns) {
      if (c.autoIncrement) {
        const maxVal = rows.reduce((m, r) => Math.max(m, Number(r[c.name]) || 0), 0);
        newRow[c.name] = maxVal + 1 + pendingOps.filter((o) => o.kind === 'INSERT').length;
      } else if (c.type === 'BOOLEAN') {
        newRow[c.name] = false;
      } else if (c.type === 'INT' || c.type === 'BIGINT' || c.type === 'DECIMAL') {
        newRow[c.name] = 0;
      } else if (c.type === 'UUID') {
        newRow[c.name] = crypto.randomUUID ? crypto.randomUUID() : `uuid-${Date.now()}`;
      } else {
        newRow[c.name] = c.defaultValue?.replace(/^'|'$/g, '') || '';
      }
    }
    const cols = activeTable.columns.map((c) => c.name);
    const sql = `INSERT INTO ${q(activeTable.name)} (${cols.map(q).join(', ')}) VALUES (${cols
      .map((c) => sqlVal(newRow[c]))
      .join(', ')});`;
    setPendingOps((prev) => [
      ...prev,
      { id: `${Date.now()}_${Math.random()}`, kind: 'INSERT', rowIndex: -1, newRow, sql },
    ]);
  };

  const stageDelete = (origIdx: number) => {
    const pkVal = rows[origIdx][pkCol];
    const sql = `DELETE FROM ${q(activeTable.name)} WHERE ${q(pkCol)} = ${sqlVal(pkVal)};`;
    setPendingOps((prev) => [
      ...prev,
      { id: `${Date.now()}_${Math.random()}`, kind: 'DELETE', rowIndex: origIdx, sql },
    ]);
  };

  const applyPending = () => {
    let nextTableRows = [...rows];
    const deletedIndexes = new Set<number>();

    for (const op of pendingOps) {
      if (op.kind === 'UPDATE' && op.column) {
        nextTableRows[op.rowIndex] = {
          ...nextTableRows[op.rowIndex],
          [op.column]: op.value ?? null,
        };
      } else if (op.kind === 'DELETE') {
        deletedIndexes.add(op.rowIndex);
      } else if (op.kind === 'INSERT' && op.newRow) {
        nextTableRows.push(op.newRow);
      }
    }

    if (deletedIndexes.size > 0) {
      nextTableRows = nextTableRows.filter((_, i) => !deletedIndexes.has(i));
    }

    onUpdateRows({ ...sampleRows, [activeTable.name]: nextTableRows });
    onLog('success', `Applied ${pendingOps.length} staged change(s) to "${activeTable.name}".`);
    onNotify(`Applied ${pendingOps.length} change(s) to ${activeTable.name}`, 'success');
    setPendingOps([]);
  };

  const exportCsv = () => {
    const headers = activeTable.columns.map((c) => c.name);
    const csv = buildSafeCsv(headers, rows);
    downloadTextFile(`${activeTable.name}.csv`, csv, 'text/csv;charset=utf-8');
    onNotify(`Exported safe ${activeTable.name}.csv (${rows.length} rows)`, 'success');
  };

  const exportExcel = () => {
    const headers = activeTable.columns.map((c) => c.name);
    downloadExcelRows(activeTable.name, headers, rows, `${activeTable.name}.xlsx`);
    onNotify(`Exported ${activeTable.name}.xlsx (${rows.length} rows)`, 'success');
  };

  const exportJson = () => {
    downloadTextFile(
      `${activeTable.name}.json`,
      JSON.stringify(rows, null, 2),
      'application/json;charset=utf-8'
    );
    onNotify(`Exported ${activeTable.name}.json (${rows.length} rows)`, 'success');
  };

  const exportPdf = () => {
    const headers = activeTable.columns.map((c) => c.name);
    const ok = downloadPrintableTablePdf(
      `Table: ${activeTable.name}`,
      `${rows.length} row(s) · Dialect: ${dialect.toUpperCase()} · Exported ${new Date().toLocaleString()}`,
      headers,
      displayedRows.map((d) => d.row)
    );
    onNotify(
      ok ? 'Opened print dialog — choose "Save as PDF"' : 'Could not open PDF print frame',
      ok ? 'info' : 'error'
    );
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-[#0B0E14]">
      {/* Toolbar */}
      <div className="min-h-11 px-3 py-1.5 bg-[#11151E] border-b border-[#252C3D] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select table for data grid"
            value={activeTable.name}
            onChange={(e) => {
              setTableName(e.target.value);
              setPendingOps([]);
              setSortCol(null);
            }}
            className="bg-[#161B26] border border-[#252C3D] rounded px-2.5 py-1 font-mono text-xs text-[#E6EAF2] outline-none"
          >
            {schema.tables.map((t) => (
              <option key={t.id} value={t.name}>
                {t.name} ({(sampleRows[t.name] || []).length})
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#68758E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search rows"
              placeholder="Search rows..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-40 sm:w-52 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded pl-8 pr-2.5 py-1 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
            />
          </div>
          <span className="text-[11px] font-mono text-[#68758E] tabular-nums hidden md:inline">
            {displayedRows.length} row(s)
          </span>
          {!canEditRows && (
            <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#FCD34D]">
              <Shield className="w-3 h-3" />
              Read-only
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!canEditRows}
            onClick={() => setSeedOpen(true)}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#10B981] disabled:opacity-40 rounded transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
          >
            <Dices className="w-3.5 h-3.5 text-[#34D399]" />
            Mock Data
          </button>
          <button
            type="button"
            disabled={!canEditRows}
            onClick={() => setImportOpen(true)}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6] disabled:opacity-40 rounded transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
          >
            <Upload className="w-3.5 h-3.5 text-[#60A5FA]" />
            Import
          </button>
          <button
            type="button"
            disabled={!canEditRows}
            onClick={stageInsert}
            className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6] disabled:opacity-40 rounded transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="w-3.5 h-3.5 text-[#10B981]" />
            Add Row
          </button>
          <div className="h-4 w-px bg-[#252C3D] mx-0.5 hidden sm:block" />
          <button
            type="button"
            onClick={exportCsv}
            title="Formula-safe CSV export"
            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3 h-3" />
            CSV
          </button>
          <button
            type="button"
            onClick={exportExcel}
            title="Export to Excel (.xlsx)"
            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3 h-3 text-[#34D399]" />
            Excel
          </button>
          <button
            type="button"
            onClick={exportJson}
            title="Export to JSON"
            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileJson className="w-3 h-3 text-[#60A5FA]" />
            JSON
          </button>
          <button
            type="button"
            onClick={exportPdf}
            title="Print or save as PDF"
            className="flex items-center gap-1 px-2 py-1 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded transition-colors whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3 h-3 text-[#F59E0B]" />
            PDF
          </button>
        </div>
      </div>

      {/* Spreadsheet Grid */}
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left font-mono text-[11.5px]">
          <thead className="sticky top-0 z-10 bg-[#161B26] border-b border-[#252C3D]">
            <tr>
              <th className="px-3 py-2 text-[#68758E] font-medium w-10 text-right">#</th>
              {activeTable.columns.map((col) => {
                const isSorted = sortCol === col.name;
                return (
                  <th
                    key={col.id}
                    className="border-l border-[#252C3D]/60 whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (sortCol === col.name) {
                          setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                        } else {
                          setSortCol(col.name);
                          setSortDir('asc');
                        }
                      }}
                      className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[#C5CEE0] hover:text-[#E6EAF2]"
                    >
                      <span>
                        <span className="font-semibold">{col.name}</span>
                        <span className="ml-1.5 text-[10px] font-normal text-[#68758E]">
                          {col.type}
                        </span>
                      </span>
                      {isSorted &&
                        (sortDir === 'asc' ? (
                          <ArrowUp className="w-3 h-3 text-[#60A5FA]" />
                        ) : (
                          <ArrowDown className="w-3 h-3 text-[#60A5FA]" />
                        ))}
                    </button>
                  </th>
                );
              })}
              <th className="px-2 py-2 border-l border-[#252C3D]/60 w-10" />
            </tr>
          </thead>
          <tbody>
            {displayedRows.map(({ row, origIdx }, displayIdx) => {
              const markedDelete = pendingOps.some(
                (o) => o.kind === 'DELETE' && o.rowIndex === origIdx
              );
              return (
                <tr
                  key={origIdx}
                  className={`border-b border-[#252C3D]/50 transition-colors ${
                    markedDelete ? 'bg-[#EF4444]/10 line-through opacity-60' : 'hover:bg-[#161B26]/70'
                  }`}
                >
                  <td className="px-3 py-1.5 text-[#68758E] text-right tabular-nums">
                    {displayIdx + 1}
                  </td>
                  {activeTable.columns.map((col) => {
                    const isEditing =
                      editingCell?.rowIdx === origIdx && editingCell?.col === col.name;
                    const stagedUpdate = [...pendingOps]
                      .reverse()
                      .find(
                        (o) =>
                          o.kind === 'UPDATE' &&
                          o.rowIndex === origIdx &&
                          o.column === col.name
                      );
                    const cellVal = stagedUpdate ? stagedUpdate.value : row[col.name];

                    return (
                      <td
                        key={col.id}
                        className={`border-l border-[#252C3D]/40 whitespace-nowrap max-w-[260px] ${
                          stagedUpdate ? 'bg-[#F59E0B]/15' : ''
                        }`}
                        onDoubleClick={() => {
                          if (!canEditRows) {
                            onNotify('Switch to Admin or Editor role to edit rows', 'warning');
                            return;
                          }
                          setEditingCell({ rowIdx: origIdx, col: col.name });
                          setEditDraft(cellVal === null || cellVal === undefined ? '' : String(cellVal));
                        }}
                      >
                        {isEditing ? (
                          <input
                            type="text"
                            autoFocus
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                            onBlur={() => stageUpdate(origIdx, col.name, editDraft)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') stageUpdate(origIdx, col.name, editDraft);
                              if (e.key === 'Escape') setEditingCell(null);
                            }}
                            className="w-full h-full px-2.5 py-1 bg-[#0B0E14] text-[#E6EAF2] border border-[#3B82F6] outline-none font-mono text-[11.5px]"
                          />
                        ) : (
                          <div
                            title={canEditRows ? 'Double-click to edit' : 'Read-only role'}
                            className={`px-3 py-1.5 truncate tabular-nums ${canEditRows ? 'cursor-text' : 'cursor-default'}`}
                          >
                            {cellVal === null || cellVal === undefined ? (
                              <span className="text-[#68758E] italic">NULL</span>
                            ) : typeof cellVal === 'boolean' ? (
                              <span className={cellVal ? 'text-[#10B981]' : 'text-[#F59E0B]'}>
                                {String(cellVal)}
                              </span>
                            ) : typeof cellVal === 'number' ? (
                              <span className="text-[#C4B5FD]">{cellVal}</span>
                            ) : (
                              <span className="text-[#E6EAF2]">{String(cellVal)}</span>
                            )}
                          </div>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-2 py-1.5 border-l border-[#252C3D]/40 text-center">
                    <button
                      type="button"
                      disabled={!canEditRows}
                      onClick={() => stageDelete(origIdx)}
                      aria-label={`Delete row ${displayIdx + 1}`}
                      className="p-1 text-[#68758E] hover:text-[#EF4444] disabled:opacity-30 rounded cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
            {displayedRows.length === 0 && (
              <tr>
                <td
                  colSpan={activeTable.columns.length + 2}
                  className="py-10 text-center text-xs text-[#68758E] font-sans"
                >
                  No rows match this view. Click Add Row to stage an INSERT statement.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Staged SQL Preview bar */}
      {pendingOps.length > 0 && (
        <div className="shrink-0 bg-[#11151E] border-t border-[#F59E0B]/40 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-[#FCD34D]">
              <Code2 className="w-4 h-4" />
              <span>
                {pendingOps.length} staged change{pendingOps.length === 1 ? '' : 's'} — SQL Preview
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingOps([])}
                className="flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#C5CEE0] bg-[#161B26] border border-[#252C3D] rounded hover:text-[#E6EAF2]"
              >
                <Undo2 className="w-3 h-3" />
                Discard
              </button>
              <button
                type="button"
                onClick={applyPending}
                className="flex items-center gap-1 px-3 py-1 text-xs font-semibold text-white bg-[#10B981] hover:bg-[#059669] rounded"
              >
                <Check className="w-3.5 h-3.5" />
                Apply Changes
              </button>
            </div>
          </div>
          <div className="max-h-28 overflow-auto bg-[#0B0E14] border border-[#252C3D] rounded p-2">
            <SqlHighlight code={stagedSql} language="sql" showLineNumbers={false} />
          </div>
        </div>
      )}
      <DataImportModal
        open={importOpen}
        table={activeTable}
        existingRowCount={rows.length}
        onClose={() => setImportOpen(false)}
        onCommit={(importedRows, mode) => {
          const nextTableRows = mode === 'replace' ? importedRows : [...rows, ...importedRows];
          onUpdateRows({ ...sampleRows, [activeTable.name]: nextTableRows });
          onLog(
            'success',
            `Imported ${importedRows.length} row(s) (${mode}) into "${activeTable.name}".`
          );
          onNotify(
            `Imported ${importedRows.length} row(s) into ${activeTable.name}`,
            'success'
          );
          setPendingOps([]);
        }}
      />
      <SeedGeneratorModal
        open={seedOpen}
        schema={schema}
        dialect={dialect}
        table={activeTable}
        sampleRows={sampleRows}
        onClose={() => setSeedOpen(false)}
        onSeedParent={(parentTableName, parentRows) => {
          const existingParents = sampleRows[parentTableName] || [];
          onUpdateRows({
            ...sampleRows,
            [parentTableName]: [...existingParents, ...parentRows],
          });
          onLog(
            'success',
            `Seeded ${parentRows.length} parent row(s) into "${parentTableName}" for FK integrity.`
          );
          onNotify(`Seeded ${parentRows.length} row(s) into ${parentTableName}`, 'success');
        }}
        onCommit={(generatedRows, mode, meta) => {
          const nextTableRows = mode === 'replace' ? generatedRows : [...rows, ...generatedRows];
          onUpdateRows({ ...sampleRows, [activeTable.name]: nextTableRows });
          onLog(
            'success',
            `Generated ${generatedRows.length} Faker.js row(s) (${mode}, locale: ${meta.locale}, seed #${meta.seed}) for "${activeTable.name}".`
          );
          onNotify(
            `Generated ${generatedRows.length} row(s) for ${activeTable.name}`,
            'success'
          );
          setPendingOps([]);
        }}
      />
    </div>
  );
};
