import React, { useMemo, useState } from 'react';
import { X, FileCode2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { parseCreateTableSQL } from '../parsers/sqlParser';
import type { ForeignKey, SchemaTable } from '../types/schema';

const SAMPLE_SQL = `CREATE TABLE organizations (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  slug VARCHAR(80) NOT NULL UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE projects (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  organization_id BIGINT NOT NULL,
  title VARCHAR(180) NOT NULL,
  budget DECIMAL(12,2) DEFAULT 0.00,
  is_archived BOOLEAN DEFAULT FALSE,
  CONSTRAINT fk_projects_org FOREIGN KEY (organization_id)
    REFERENCES organizations(id) ON DELETE CASCADE
);

CREATE INDEX idx_projects_org ON projects (organization_id);`;

interface ReverseEngineerModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (tables: SchemaTable[], foreignKeys: ForeignKey[], mode: 'merge' | 'replace') => void;
}

export const ReverseEngineerModal: React.FC<ReverseEngineerModalProps> = ({
  open,
  onClose,
  onImport,
}) => {
  const [sqlText, setSqlText] = useState(SAMPLE_SQL);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');

  const parsed = useMemo(() => parseCreateTableSQL(sqlText), [sqlText]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Reverse Engineer SQL"
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[#11151E] border border-[#323B52] rounded-lg shadow-2xl flex flex-col max-h-[85vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#252C3D] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-[#38BDF8]" />
            <h2 className="text-sm font-semibold text-[#E6EAF2]">
              Reverse Engineer SQL into ERD
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] rounded hover:bg-[#1D2432]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 flex-1 overflow-y-auto flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 text-xs text-[#94A0B8]">
            <span>
              Paste CREATE TABLE and CREATE INDEX statements (MySQL, PostgreSQL, SQLite, MSSQL, or Oracle).
            </span>
            <button
              type="button"
              onClick={() => setSqlText(SAMPLE_SQL)}
              className="text-[#60A5FA] hover:text-[#93C5FD] whitespace-nowrap shrink-0"
            >
              Load sample
            </button>
          </div>

          <textarea
            aria-label="SQL DDL input"
            value={sqlText}
            onChange={(e) => setSqlText(e.target.value)}
            rows={11}
            spellCheck={false}
            className="w-full bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded-md p-3 font-mono text-[12px] text-[#E6EAF2] leading-relaxed outline-none resize-y"
          />

          {/* Live parse preview */}
          <div className="p-3 rounded-md bg-[#161B26] border border-[#252C3D] flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5 font-medium text-[#E6EAF2]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
                <span>
                  Detected {parsed.tables.length} table(s) · {parsed.foreignKeys.length} relationship(s)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-[11px] text-[#C5CEE0] cursor-pointer">
                  <input
                    type="radio"
                    name="import-mode"
                    checked={mode === 'merge'}
                    onChange={() => setMode('merge')}
                    className="accent-[#3B82F6]"
                  />
                  Merge into canvas
                </label>
                <label className="flex items-center gap-1 text-[11px] text-[#C5CEE0] cursor-pointer">
                  <input
                    type="radio"
                    name="import-mode"
                    checked={mode === 'replace'}
                    onChange={() => setMode('replace')}
                    className="accent-[#3B82F6]"
                  />
                  Replace schema
                </label>
              </div>
            </div>

            {parsed.tables.length > 0 && (
              <div className="flex flex-wrap gap-3 text-[11px] font-mono text-[#94A0B8]">
                {parsed.tables.map((t) => (
                  <span key={t.id}>
                    <strong className="text-[#E6EAF2] font-medium">{t.name}</strong> ({t.columns.length} cols)
                  </span>
                ))}
              </div>
            )}

            {parsed.warnings.length > 0 && (
              <div className="flex flex-col gap-1 mt-1">
                {parsed.warnings.map((w, i) => (
                  <div key={i} className="flex items-start gap-1.5 text-[11px] text-[#F59E0B]">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[#252C3D] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={parsed.tables.length === 0}
            onClick={() => {
              onImport(parsed.tables, parsed.foreignKeys, mode);
              onClose();
            }}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 rounded"
          >
            Import {parsed.tables.length} Table{parsed.tables.length === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  );
};
