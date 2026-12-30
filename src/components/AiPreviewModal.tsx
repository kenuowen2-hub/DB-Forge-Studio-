import React, { useState } from 'react';
import {
  X,
  Table2,
  Link2,
  Eye,
  TerminalSquare,
  AlertTriangle,
  ShieldCheck,
  Merge,
  Replace,
} from 'lucide-react';
import type { AiGeneratedSchemaPayload, AiPatchOperation } from '../types/ai';

interface AiGeneratedPreviewModalProps {
  open: boolean;
  payload: AiGeneratedSchemaPayload | null;
  existingTableCount: number;
  onClose: () => void;
  onConfirm: (mode: 'merge' | 'replace', createSnapshot: boolean) => void;
}

export const AiGeneratedPreviewModal: React.FC<AiGeneratedPreviewModalProps> = ({
  open,
  payload,
  existingTableCount,
  onClose,
  onConfirm,
}) => {
  const [mode, setMode] = useState<'merge' | 'replace'>(
    existingTableCount > 0 ? 'merge' : 'replace'
  );
  const [createSnapshot, setCreateSnapshot] = useState(true);

  if (!open || !payload) return null;

  const totalSeedRows = payload.sampleRows.reduce((sum, s) => sum + s.rows.length, 0);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Preview generated schema"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-[2px] p-4"
    >
      <div className="w-full max-w-3xl max-h-[85vh] bg-[#11151E] border border-[#252C3D] rounded-lg shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-[#252C3D] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-[#E6EAF2]">
              Preview Generated Schema: {payload.projectTitle}
            </h2>
            <p className="text-[11px] text-[#94A0B8] mt-0.5">{payload.summary}</p>
          </div>
          <button
            type="button"
            aria-label="Close preview"
            onClick={onClose}
            className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] rounded hover:bg-[#1D2432]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary counts */}
        <div className="px-4 py-2.5 bg-[#0B0E14] border-b border-[#252C3D] grid grid-cols-4 gap-2 text-xs shrink-0">
          <div className="flex items-center gap-1.5 text-[#C5CEE0]">
            <Table2 className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span className="font-mono tabular-nums">{payload.tables.length}</span> tables
          </div>
          <div className="flex items-center gap-1.5 text-[#C5CEE0]">
            <Link2 className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span className="font-mono tabular-nums">{payload.foreignKeys.length}</span> relations
          </div>
          <div className="flex items-center gap-1.5 text-[#C5CEE0]">
            <Eye className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span className="font-mono tabular-nums">{payload.views.length}</span> views
          </div>
          <div className="flex items-center gap-1.5 text-[#C5CEE0]">
            <TerminalSquare className="w-3.5 h-3.5 text-[#10B981]" />
            <span className="font-mono tabular-nums">{totalSeedRows}</span> seed rows
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {payload.tables.map((t) => (
              <div
                key={t.name}
                className="p-3 rounded-md bg-[#161B26] border border-[#252C3D] flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#E6EAF2]">{t.name}</span>
                  <span className="font-mono text-[10px] text-[#68758E] tabular-nums">
                    {t.columns.length} cols
                  </span>
                </div>
                {t.comment && (
                  <p className="text-[11px] text-[#94A0B8] leading-snug">{t.comment}</p>
                )}
                <div className="mt-1 flex flex-wrap gap-1">
                  {t.columns.slice(0, 8).map((c) => (
                    <span
                      key={c.name}
                      className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#0B0E14] text-[#C5CEE0] border border-[#252C3D]"
                    >
                      {c.primaryKey ? 'PK ' : ''}
                      {c.name}: {c.type}
                    </span>
                  ))}
                  {t.columns.length > 8 && (
                    <span className="font-mono text-[10px] text-[#68758E] self-center">
                      +{t.columns.length - 8} more
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {payload.views.length > 0 && (
            <div className="p-3 rounded-md bg-[#161B26] border border-[#252C3D]">
              <div className="text-[11px] font-semibold text-[#94A0B8] mb-1.5">
                SQL Views ({payload.views.length})
              </div>
              <div className="flex flex-col gap-1 font-mono text-[11px] text-[#C5CEE0]">
                {payload.views.map((v) => (
                  <div key={v.name} className="truncate">
                    <span className="text-[#38BDF8]">{v.name}</span>
                    {v.comment ? <span className="text-[#68758E]"> — {v.comment}</span> : null}
                  </div>
                ))}
              </div>
            </div>
          )}

          {payload.starterQueries.length > 0 && (
            <div className="p-3 rounded-md bg-[#161B26] border border-[#252C3D]">
              <div className="text-[11px] font-semibold text-[#94A0B8] mb-1.5">
                Starter Queries ({payload.starterQueries.length})
              </div>
              <div className="flex flex-col gap-1 text-[11px] text-[#C5CEE0]">
                {payload.starterQueries.map((q) => (
                  <div key={q.title} className="truncate">
                    <span className="font-medium text-[#E6EAF2]">{q.title}</span>
                    {q.description ? (
                      <span className="text-[#68758E]"> — {q.description}</span>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer controls */}
        <div className="px-4 py-3 border-t border-[#252C3D] bg-[#0B0E14] flex flex-col gap-3 shrink-0">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('merge')}
              className={`flex items-center gap-2 p-2.5 rounded-md border text-left transition-colors ${
                mode === 'merge'
                  ? 'bg-[#3B82F6]/15 border-[#3B82F6]/60 text-[#E6EAF2]'
                  : 'bg-[#161B26] border-[#252C3D] text-[#94A0B8] hover:text-[#E6EAF2]'
              }`}
            >
              <Merge className="w-4 h-4 shrink-0 text-[#60A5FA]" />
              <div>
                <div className="text-xs font-semibold">Merge into Schema</div>
                <div className="text-[10.5px] text-[#94A0B8]">Keep existing tables and add new ones</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode('replace')}
              className={`flex items-center gap-2 p-2.5 rounded-md border text-left transition-colors ${
                mode === 'replace'
                  ? 'bg-[#F59E0B]/15 border-[#F59E0B]/60 text-[#E6EAF2]'
                  : 'bg-[#161B26] border-[#252C3D] text-[#94A0B8] hover:text-[#E6EAF2]'
              }`}
            >
              <Replace className="w-4 h-4 shrink-0 text-[#F59E0B]" />
              <div>
                <div className="text-xs font-semibold">Replace Schema</div>
                <div className="text-[10.5px] text-[#94A0B8]">
                  Saves a baseline snapshot first
                </div>
              </div>
            </button>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-[#C5CEE0] cursor-pointer">
              <input
                type="checkbox"
                checked={mode === 'replace' ? true : createSnapshot}
                disabled={mode === 'replace'}
                onChange={(e) => setCreateSnapshot(e.target.checked)}
                className="accent-[#10B981]"
              />
              <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
              <span>Save automatic baseline snapshot before applying</span>
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-xs font-medium text-[#C5CEE0] bg-[#161B26] border border-[#252C3D] rounded hover:bg-[#1D2432]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => onConfirm(mode, mode === 'replace' ? true : createSnapshot)}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded transition-colors"
              >
                {mode === 'merge' ? 'Merge onto Canvas' : 'Replace & Load'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface AiDestructiveConfirmModalProps {
  open: boolean;
  title: string;
  operations: AiPatchOperation[];
  staleWarning?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export const AiDestructiveConfirmModal: React.FC<AiDestructiveConfirmModalProps> = ({
  open,
  title,
  operations,
  staleWarning,
  onCancel,
  onConfirm,
}) => {
  if (!open || operations.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Confirm destructive AI changes"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4"
    >
      <div className="w-full max-w-lg bg-[#11151E] border border-[#EF4444]/40 rounded-lg shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#252C3D] flex items-center gap-2.5 bg-[#EF4444]/10">
          <AlertTriangle className="w-4 h-4 text-[#EF4444] shrink-0" />
          <h2 className="text-sm font-semibold text-[#FECACA]">{title}</h2>
        </div>

        <div className="p-4 flex flex-col gap-3">
          {staleWarning && (
            <div className="p-2.5 rounded bg-[#F59E0B]/15 border border-[#F59E0B]/40 text-[11.5px] text-[#FDE68A] leading-snug">
              {staleWarning}
            </div>
          )}
          <p className="text-xs text-[#C5CEE0] leading-relaxed">
            The following AI change(s) remove schema objects or data rows. DBForge Studio will automatically save a baseline snapshot before applying so you can revert at any time.
          </p>

          <div className="flex flex-col gap-1.5 max-h-52 overflow-y-auto">
            {operations.map((op, i) => (
              <div
                key={`${op.op}-${i}`}
                className="p-2.5 rounded bg-[#0B0E14] border border-[#EF4444]/30 font-mono text-[11px] text-[#FECACA]"
              >
                <span className="uppercase font-semibold mr-2">{op.op}</span>
                <span>{op.description}</span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#252C3D]">
            <button
              type="button"
              onClick={onCancel}
              className="px-3 py-1.5 text-xs font-medium text-[#C5CEE0] bg-[#161B26] border border-[#252C3D] rounded hover:bg-[#1D2432]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded transition-colors"
            >
              Snapshot &amp; Apply Change
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
