import React, { useState } from 'react';
import {
  ChevronUp,
  Copy,
  Download,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Trash2,
  Code2,
  Terminal,
  ShieldAlert,
  X,
} from 'lucide-react';
import { SqlHighlight } from './SqlHighlight';
import { downloadTextFile } from '../utils/download';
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
  const [isResizing, setIsResizing] = useState(false);
  const [logFilter, setLogFilter] = useState<'all' | 'error' | 'warning' | 'info' | 'success'>('all');
  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warning').length;
  const filteredLogs = logFilter === 'all' ? logs : logs.filter((l) => l.level === logFilter);

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
    const startY = e.clientY;
    const startH = height;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(120, Math.min(460, startH + (startY - ev.clientY)));
      setHeight(next);
    };
    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <section
      aria-label="SQL Output and Diagnostics"
      aria-hidden={!open}
      style={{
        height: open ? height + 40 : 0,
      }}
      className={`shrink-0 bg-[#11151E] flex flex-col overflow-hidden ${
        isResizing ? '' : 'transition-[height,opacity] duration-200 ease-out'
      } ${
        open
          ? 'border-t border-[#252C3D] opacity-100'
          : 'border-t-0 opacity-0 pointer-events-none invisible'
      }`}
    >
      {open && (
        <div
          onMouseDown={startResize}
          title="Drag to resize drawer"
          className="h-1 shrink-0 cursor-ns-resize bg-transparent hover:bg-[#3B82F6]/60 transition-colors"
        />
      )}

      {/* Drawer header bar */}
      <div className="h-9 shrink-0 px-3 flex items-center justify-between gap-3 border-b border-[#252C3D]/80 select-none overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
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

          {open && activeTab === 'console' && (
            <div className="flex items-center gap-1">
              {(['all', 'error', 'warning', 'info'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLogFilter(lvl)}
                  className={`px-2 py-0.5 rounded text-[10.5px] font-medium capitalize transition-colors cursor-pointer ${
                    logFilter === lvl
                      ? 'bg-[#3B82F6]/20 text-[#93C5FD]'
                      : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                  }`}
                >
                  {lvl === 'all' ? 'All' : lvl === 'info' ? 'Info' : `${lvl}s`}
                </button>
              ))}
              {logs.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `dbforge_console_${new Date().toISOString().slice(0, 10)}.json`,
                        JSON.stringify(logs, null, 2),
                        'application/json'
                      )
                    }
                    className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    Export Log
                  </button>
                  <button
                    type="button"
                    onClick={onClearLogs}
                    className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear
                  </button>
                </>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onToggle}
            aria-label={open ? 'Collapse bottom drawer' : 'Expand bottom drawer'}
            title={open ? 'Hide Bottom Drawer (Ctrl+J)' : 'Show Bottom Drawer (Ctrl+J)'}
            className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded transition-colors cursor-pointer"
          >
            {open ? <X className="w-3.5 h-3.5" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Drawer body */}
      <div className="flex-1 min-h-0 overflow-auto bg-[#0D1118]">
          {activeTab === 'ddl' && (
            <div className="p-2.5">
              <SqlHighlight code={ddl} language="sql" />
            </div>
          )}

          {activeTab === 'console' && (
            <div className="p-2.5 font-mono text-[11.5px] flex flex-col gap-1">
              {filteredLogs.length === 0 ? (
                <p className="text-[#68758E] py-4 text-center">
                  {logs.length === 0
                    ? 'No console entries yet. Run a query or apply an edit to see output here.'
                    : `No ${logFilter} entries in console log.`}
                </p>
              ) : (
                filteredLogs.map((log) => (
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
    </section>
  );
};
