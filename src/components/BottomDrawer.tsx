import React, { useState } from 'react';
import {
  ChevronUp,
  ChevronDown,
  Copy,
  Download,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Trash2,
  Code2,
  Terminal,
  ShieldAlert,
} from 'lucide-react';
import { SqlHighlight } from './SqlHighlight';
import type { ConsoleLogEntry, SqlDialect, ValidationIssue } from '../types/schema';

export type DrawerTab = 'ddl' | 'console' | 'issues';

interface BottomDrawerProps {
  open: boolean;
  onToggle: () => void;
  activeTab: DrawerTab;
  onTabChange: (tab: DrawerTab) => void;
  ddl: string;
  dialect: SqlDialect;
  includeSeeds: boolean;
  onToggleIncludeSeeds: () => void;
  onCopyDdl: () => void;
  onDownloadDdl: () => void;
  logs: ConsoleLogEntry[];
  onClearLogs: () => void;
  issues: ValidationIssue[];
  onJumpToTable: (tableId: string) => void;
}

export const BottomDrawer: React.FC<BottomDrawerProps> = ({
  open,
  onToggle,
  activeTab,
  onTabChange,
  ddl,
  dialect,
  includeSeeds,
  onToggleIncludeSeeds,
  onCopyDdl,
  onDownloadDdl,
  logs,
  onClearLogs,
  issues,
  onJumpToTable,
}) => {
  const [height, setHeight] = useState(210);
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warning').length;

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = height;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(120, Math.min(460, startH + (startY - ev.clientY)));
      setHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <section
      aria-label="SQL Output and Diagnostics"
      className="shrink-0 bg-[#11151E] border-t border-[#252C3D] flex flex-col"
    >
      {open && (
        <div
          onMouseDown={startResize}
          title="Drag to resize drawer"
          className="h-1 cursor-ns-resize bg-transparent hover:bg-[#3B82F6]/60 transition-colors"
        />
      )}

      {/* Drawer header bar */}
      <div className="h-9 px-3 flex items-center justify-between gap-3 border-b border-[#252C3D]/80 select-none">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onTabChange('ddl');
              if (!open) onToggle();
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-medium transition-colors whitespace-nowrap ${
              open && activeTab === 'ddl'
                ? 'bg-[#1D2432] text-[#E6EAF2]'
                : 'text-[#94A0B8] hover:text-[#E6EAF2]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5 text-[#60A5FA]" />
            <span>Live SQL DDL</span>
            <span className="font-mono text-[10px] text-[#68758E] ml-0.5">{dialect}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onTabChange('console');
              if (!open) onToggle();
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-medium transition-colors whitespace-nowrap ${
              open && activeTab === 'console'
                ? 'bg-[#1D2432] text-[#E6EAF2]'
                : 'text-[#94A0B8] hover:text-[#E6EAF2]'
            }`}
          >
            <Terminal className="w-3.5 h-3.5 text-[#94A0B8]" />
            <span>Console</span>
            <span className="font-mono text-[10px] text-[#68758E] tabular-nums">
              {logs.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onTabChange('issues');
              if (!open) onToggle();
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11.5px] font-medium transition-colors whitespace-nowrap ${
              open && activeTab === 'issues'
                ? 'bg-[#1D2432] text-[#E6EAF2]'
                : 'text-[#94A0B8] hover:text-[#E6EAF2]'
            }`}
          >
            <ShieldAlert
              className={`w-3.5 h-3.5 ${
                errorCount > 0
                  ? 'text-[#EF4444]'
                  : warnCount > 0
                    ? 'text-[#F59E0B]'
                    : 'text-[#10B981]'
              }`}
            />
            <span>Validation</span>
            <span className="font-mono text-[10px] tabular-nums text-[#94A0B8]">
              {errorCount > 0
                ? `${errorCount} err`
                : warnCount > 0
                  ? `${warnCount} warn`
                  : 'OK'}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {open && activeTab === 'ddl' && (
            <>
              <label className="flex items-center gap-1.5 text-[11px] text-[#94A0B8] cursor-pointer mr-1 whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={includeSeeds}
                  onChange={onToggleIncludeSeeds}
                  className="accent-[#3B82F6] rounded"
                />
                <span>Include seed INSERTs</span>
              </label>
              <button
                type="button"
                onClick={onCopyDdl}
                className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#C5CEE0] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded transition-colors whitespace-nowrap"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>
              <button
                type="button"
                onClick={onDownloadDdl}
                className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#C5CEE0] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded transition-colors whitespace-nowrap"
              >
                <Download className="w-3 h-3" />
                .sql
              </button>
            </>
          )}

          {open && activeTab === 'console' && logs.length > 0 && (
            <button
              type="button"
              onClick={onClearLogs}
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          )}

          <button
            type="button"
            onClick={onToggle}
            aria-label={open ? 'Collapse bottom drawer' : 'Expand bottom drawer'}
            className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded transition-colors"
          >
            {open ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Drawer body */}
      {open && (
        <div style={{ height }} className="overflow-auto bg-[#0D1118]">
          {activeTab === 'ddl' && (
            <div className="p-2.5">
              <SqlHighlight code={ddl} language="sql" />
            </div>
          )}

          {activeTab === 'console' && (
            <div className="p-2.5 font-mono text-[11.5px] flex flex-col gap-1">
              {logs.length === 0 ? (
                <p className="text-[#68758E] py-4 text-center">
                  No console entries yet. Run a query or apply an edit to see output here.
                </p>
              ) : (
                logs.map((log) => (
                  <div
                    key={log.id}
                    className="flex items-start gap-2.5 px-2 py-1 rounded hover:bg-[#161B26]"
                  >
                    <span className="text-[#68758E] tabular-nums shrink-0">{log.timestamp}</span>
                    <span
                      className={`uppercase text-[10px] font-semibold w-12 shrink-0 ${
                        log.level === 'error'
                          ? 'text-[#EF4444]'
                          : log.level === 'warning'
                            ? 'text-[#F59E0B]'
                            : log.level === 'success'
                              ? 'text-[#10B981]'
                              : 'text-[#60A5FA]'
                      }`}
                    >
                      {log.level}
                    </span>
                    <span className="text-[#D8DEE9] flex-1">{log.message}</span>
                    {log.durationMs !== undefined && (
                      <span className="text-[#68758E] tabular-nums shrink-0">
                        {log.durationMs}ms
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'issues' && (
            <div className="p-2.5 flex flex-col gap-1">
              {issues.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-6 text-xs text-[#10B981]">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Schema validation passed with zero errors or warnings.</span>
                </div>
              ) : (
                issues.map((issue) => (
                  <div
                    key={issue.id}
                    className="flex items-start gap-2.5 px-3 py-2 rounded bg-[#161B26] border border-[#252C3D]"
                  >
                    {issue.severity === 'error' ? (
                      <XCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-[#E6EAF2]">{issue.message}</p>
                      {issue.suggestion && (
                        <p className="text-[11px] text-[#94A0B8] mt-0.5">{issue.suggestion}</p>
                      )}
                    </div>
                    {issue.tableId && (
                      <button
                        type="button"
                        onClick={() => onJumpToTable(issue.tableId!)}
                        className="text-[11px] font-medium text-[#60A5FA] hover:text-[#93C5FD] whitespace-nowrap shrink-0"
                      >
                        Inspect
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
