import React, { useMemo, useRef, useState } from 'react';
import { Upload, X, FileSpreadsheet, AlertTriangle, Check } from 'lucide-react';
import type { RowRecord, SchemaTable } from '../types/schema';
import {
  applyColumnMapping,
  autoDetectAndParseData,
  buildDefaultColumnMapping,
  type ParsedTabularData,
} from '../utils/dataImport';

interface DataImportModalProps {
  open: boolean;
  table: SchemaTable;
  existingRowCount: number;
  onClose: () => void;
  onCommit: (rows: RowRecord[], mode: 'append' | 'replace') => void;
}

export const DataImportModal: React.FC<DataImportModalProps> = ({
  open,
  table,
  existingRowCount,
  onClose,
  onCommit,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState<string | undefined>(undefined);
  const [mode, setMode] = useState<'append' | 'replace'>('append');
  const [mappingOverrides, setMappingOverrides] = useState<Record<string, string>>({});

  const { parsed, parseError } = useMemo<{
    parsed: ParsedTabularData | null;
    parseError: string | null;
  }>(() => {
    if (!rawText.trim()) {
      return { parsed: null, parseError: null };
    }
    try {
      const out = autoDetectAndParseData(rawText, fileName);
      return { parsed: out, parseError: null };
    } catch (err) {
      return {
        parsed: null,
        parseError: err instanceof Error ? err.message : 'Could not parse input.',
      };
    }
  }, [rawText, fileName]);

  const effectiveMapping = useMemo(() => {
    if (!parsed) return {};
    const defaults = buildDefaultColumnMapping(parsed.headers, table);
    const merged: Record<string, string> = {};
    for (const h of parsed.headers) {
      merged[h] = h in mappingOverrides ? mappingOverrides[h] : defaults[h];
    }
    return merged;
  }, [parsed, table, mappingOverrides]);

  const mappedPreview = useMemo(() => {
    if (!parsed) return null;
    return applyColumnMapping(parsed, table, effectiveMapping);
  }, [parsed, table, effectiveMapping]);

  if (!open) return null;

  const handleFile = (file: File) => {
    setFileName(file.name);
    setMappingOverrides({});
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(String(reader.result ?? ''));
    };
    reader.readAsText(file);
  };

  const resetAndClose = () => {
    setRawText('');
    setFileName(undefined);
    setMappingOverrides({});
    onClose();
  };

  const activeMappedCols = table.columns.filter((c) =>
    Object.values(effectiveMapping).includes(c.name)
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Import CSV or JSON into ${table.name}`}
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl max-h-[88vh] bg-[#11151E] border border-[#252C3D] rounded-lg shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#252C3D] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#10B981]" />
            <div>
              <h2 className="text-sm font-semibold text-[#E6EAF2]">
                Import CSV / JSON into <span className="font-mono text-[#60A5FA]">{table.name}</span>
              </h2>
              <p className="text-[11px] text-[#94A0B8]">
                Upload a file or paste tabular records, verify column mapping, and append or replace rows.
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close import modal"
            onClick={resetAndClose}
            className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.tsv,.json,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6] rounded"
              >
                <Upload className="w-3.5 h-3.5 text-[#60A5FA]" />
                Choose CSV / JSON File
              </button>
              {fileName && (
                <span className="font-mono text-[11px] text-[#94A0B8]">{fileName}</span>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#C5CEE0]">
                <input
                  type="radio"
                  name="importMode"
                  checked={mode === 'append'}
                  onChange={() => setMode('append')}
                  className="accent-[#3B82F6]"
                />
                Append ({existingRowCount} existing)
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#C5CEE0]">
                <input
                  type="radio"
                  name="importMode"
                  checked={mode === 'replace'}
                  onChange={() => setMode('replace')}
                  className="accent-[#F59E0B]"
                />
                Replace rows
              </label>
            </div>
          </div>

          <textarea
            rows={4}
            aria-label="Paste CSV or JSON rows"
            placeholder={'Paste CSV (with header row) or a JSON array of objects...\ne.g. id,email,full_name\n10,ada@example.com,Ada Lovelace'}
            value={rawText}
            onChange={(e) => {
              setFileName(undefined);
              setRawText(e.target.value);
              setMappingOverrides({});
            }}
            className="w-full bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-2 font-mono text-[11.5px] text-[#E6EAF2] placeholder:text-[#68758E] outline-none resize-y"
          />

          {parseError && (
            <div className="p-2.5 rounded bg-[#EF4444]/10 border border-[#EF4444]/35 text-xs text-[#FECACA] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {parsed && parsed.headers.length > 0 && (
            <>
              <div>
                <div className="text-[11px] font-semibold text-[#C5CEE0] mb-2">
                  Column Mapping ({parsed.format.toUpperCase()} · {parsed.rows.length} source row(s))
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {parsed.headers.map((header) => (
                    <div
                      key={header}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#161B26] border border-[#252C3D]"
                    >
                      <span className="font-mono text-[11px] text-[#E6EAF2] truncate">
                        {header}
                      </span>
                      <select
                        aria-label={`Map source column ${header}`}
                        value={effectiveMapping[header] || ''}
                        onChange={(e) =>
                          setMappingOverrides((prev) => ({
                            ...prev,
                            [header]: e.target.value,
                          }))
                        }
                        className="h-6 max-w-[160px] bg-[#0B0E14] border border-[#252C3D] rounded px-1.5 font-mono text-[10.5px] text-[#E6EAF2] outline-none"
                      >
                        <option value="">(Skip)</option>
                        {table.columns.map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name} ({c.type})
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {mappedPreview && mappedPreview.rows.length > 0 && activeMappedCols.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-[#C5CEE0] mb-1.5 flex items-center justify-between">
                    <span>Preview (first {Math.min(5, mappedPreview.rows.length)} of {mappedPreview.rows.length} rows)</span>
                    <span className="font-mono text-[10px] text-[#68758E]">
                      {mappedPreview.coercedCount} typed value(s)
                      {mappedPreview.skippedEmptyCount > 0
                        ? ` · ${mappedPreview.skippedEmptyCount} empty skipped`
                        : ''}
                    </span>
                  </div>
                  <div className="rounded border border-[#252C3D] overflow-auto max-h-44 bg-[#0B0E14]">
                    <table className="w-full border-collapse text-left font-mono text-[11px]">
                      <thead className="sticky top-0 bg-[#161B26] border-b border-[#252C3D]">
                        <tr>
                          {activeMappedCols.map((c) => (
                            <th
                              key={c.id}
                              className="px-2.5 py-1.5 text-[#C5CEE0] font-semibold whitespace-nowrap border-r border-[#252C3D]/50"
                            >
                              {c.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {mappedPreview.rows.slice(0, 5).map((r, i) => (
                          <tr key={i} className="border-b border-[#252C3D]/40">
                            {activeMappedCols.map((c) => {
                              const v = r[c.name];
                              return (
                                <td
                                  key={c.id}
                                  className="px-2.5 py-1 text-[#E6EAF2] whitespace-nowrap max-w-[180px] truncate border-r border-[#252C3D]/30"
                                >
                                  {v === null || v === undefined ? (
                                    <span className="text-[#68758E] italic">NULL</span>
                                  ) : (
                                    String(v)
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[#252C3D] bg-[#0F131C] flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-[#94A0B8]">
            {mode === 'replace' && existingRowCount > 0
              ? `Replaces ${existingRowCount} existing row(s) in ${table.name}.`
              : `Appends rows to ${table.name}.`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAndClose}
              className="px-3 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!mappedPreview || mappedPreview.rows.length === 0 || activeMappedCols.length === 0}
              onClick={() => {
                if (!mappedPreview) return;
                onCommit(mappedPreview.rows, mode);
                resetAndClose();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#10B981] hover:bg-[#059669] disabled:opacity-40 rounded"
            >
              <Check className="w-3.5 h-3.5" />
              Import {mappedPreview?.rows.length || 0} Row(s)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
