import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  BookOpen,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileText,
  Gauge,
  Network,
  Plug,
  RotateCcw,
  Shield,
  ShieldAlert,
  Sparkles,
  Table2,
  TerminalSquare,
  Trash2,
} from 'lucide-react';
import type {
  ConsoleLogEntry,
  DatabaseProject,
  WorkspaceTab,
} from '../types/schema';
import type { ProjectBackupRecord } from '../utils/backupStore';
import { runDatabasePerformanceAudit } from '../utils/perfAudit';
import {
  WORKSPACE_ROLE_LIST,
  WORKSPACE_ROLE_POLICIES,
  generateDbGrantSql,
  type WorkspaceRole,
} from '../utils/rolePolicy';
import { checkConnectionSecurityWarnings } from '../utils/securityHelpers';
import { copyToClipboard, downloadTextFile } from '../utils/download';
import { SqlHighlight } from './SqlHighlight';

interface OverviewDashboardViewProps {
  project: DatabaseProject;
  logs: ConsoleLogEntry[];
  backups: ProjectBackupRecord[];
  workspaceRole: WorkspaceRole;
  onChangeRole: (role: WorkspaceRole) => void;
  onCreateBackup: () => void;
  onRestoreBackup: (backup: ProjectBackupRecord) => void;
  onClearBackups: () => void;
  onOpenWorkspace: (tab: WorkspaceTab) => void;
  onOpenPerfAudit: () => void;
  onOpenCrashTest: () => void;
  onOpenSeedGenerator: () => void;
  onNotify: (title: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

export const OverviewDashboardView: React.FC<OverviewDashboardViewProps> = ({
  project,
  logs,
  backups,
  workspaceRole,
  onChangeRole,
  onCreateBackup,
  onRestoreBackup,
  onClearBackups,
  onOpenWorkspace,
  onOpenPerfAudit,
  onOpenCrashTest,
  onOpenSeedGenerator,
  onNotify,
}) => {
  const [confirmRestoreId, setConfirmRestoreId] = useState<string | null>(null);
  const [confirmClearBackups, setConfirmClearBackups] = useState(false);
  const [grantRoleName, setGrantRoleName] = useState('app_readonly');
  const [grantPreset, setGrantPreset] = useState<'readonly' | 'readwrite' | 'admin'>('readonly');

  const perfReport = useMemo(
    () =>
      runDatabasePerformanceAudit({
        schema: project.schema,
        dialect: project.dialect,
        sampleRows: project.sampleRows,
      }),
    [project.schema, project.dialect, project.sampleRows]
  );

  const stats = useMemo(() => {
    const tables = project.schema.tables.length;
    const columns = project.schema.tables.reduce((s, t) => s + t.columns.length, 0);
    const indexes = project.schema.tables.reduce((s, t) => s + t.indexes.length, 0);
    const rows = Object.values(project.sampleRows || {}).reduce(
      (s, list) => s + (Array.isArray(list) ? list.length : 0),
      0
    );
    const history = project.queryHistory ?? [];
    const avgMs =
      history.length > 0
        ? Math.round(history.reduce((s, h) => s + h.durationMs, 0) / history.length)
        : 0;
    const queryErrors = history.filter((h) => h.status === 'error').length;
    const logErrors = logs.filter((l) => l.level === 'error').length;
    const connWarnings = project.connections.reduce(
      (s, c) => s + checkConnectionSecurityWarnings(c).length,
      0
    );
    return {
      tables,
      columns,
      indexes,
      rows,
      fks: project.schema.foreignKeys.length,
      views: project.schema.views.length,
      enums: project.schema.enums.length,
      savedQueries: (project.savedQueries ?? []).length,
      runs: history.length,
      avgMs,
      queryErrors,
      logErrors,
      connWarnings,
    };
  }, [project, logs]);

  const grantSql = useMemo(
    () =>
      generateDbGrantSql({
        dialect: project.dialect,
        roleName: grantRoleName,
        databaseName: project.connections[0]?.database || project.name,
        preset: grantPreset,
        tables: project.schema.tables.map((t) => t.name),
      }),
    [project.dialect, project.name, project.connections, project.schema.tables, grantRoleName, grantPreset]
  );

  const activePolicy = WORKSPACE_ROLE_POLICIES[workspaceRole];
  const gradeColor =
    perfReport.grade === 'A'
      ? 'text-[#10B981]'
      : perfReport.grade === 'B'
        ? 'text-[#38BDF8]'
        : perfReport.grade === 'C'
          ? 'text-[#F59E0B]'
          : 'text-[#EF4444]';

  const recentLogs = logs.slice(0, 8);

  return (
    <div className="flex-1 overflow-y-auto bg-[#0B0E14] p-4 md:p-6">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header & Quick Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#252C3D] pb-4">
          <div>
            <h1 className="text-lg font-semibold text-[#E6EAF2] flex items-center gap-2">
              <Database className="w-5 h-5 text-[#60A5FA]" />
              {project.name} — Workspace Overview
            </h1>
            <p className="text-xs text-[#94A0B8] mt-1">
              {project.description || 'Database modeling, querying, auditing, and backup center.'} ·{' '}
              <span className="font-mono text-[#E6EAF2]">{project.dialect.toUpperCase()}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenWorkspace('schema')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6] text-xs font-medium text-[#E6EAF2] cursor-pointer"
            >
              <Network className="w-3.5 h-3.5 text-[#60A5FA]" />
              Schema ERD
            </button>
            <button
              type="button"
              onClick={() => onOpenWorkspace('sql')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6] text-xs font-medium text-[#E6EAF2] cursor-pointer"
            >
              <TerminalSquare className="w-3.5 h-3.5 text-[#38BDF8]" />
              SQL Editor
            </button>
            <button
              type="button"
              onClick={onOpenPerfAudit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#161B26] border border-[#252C3D] hover:border-[#10B981] text-xs font-medium text-[#E6EAF2] cursor-pointer"
            >
              <Gauge className="w-3.5 h-3.5 text-[#10B981]" />
              Perf Audit
            </button>
            <button
              type="button"
              onClick={onOpenCrashTest}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#161B26] border border-[#252C3D] hover:border-[#F59E0B] text-xs font-medium text-[#E6EAF2] cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#F59E0B]" />
              Crash Test
            </button>
            <button
              type="button"
              onClick={() => onOpenWorkspace('training')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#3B82F6] hover:bg-[#2563EB] text-xs font-semibold text-white cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Training Manual
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 rounded-lg bg-[#11151E] border border-[#252C3D]">
            <div className="flex items-center justify-between text-[11px] text-[#94A0B8]">
              <span>Schema Health Score</span>
              <Gauge className="w-4 h-4 text-[#10B981]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className={`text-2xl font-bold font-mono tabular-nums ${gradeColor}`}>
                {perfReport.score}
              </span>
              <span className="text-xs font-mono text-[#68758E]">/ 100 (Grade {perfReport.grade})</span>
            </div>
            <p className="mt-1 text-[11px] text-[#68758E]">
              {perfReport.stats.missingPrimaryKeys} missing PK · {perfReport.stats.unindexedForeignKeys} unindexed FK
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#11151E] border border-[#252C3D]">
            <div className="flex items-center justify-between text-[11px] text-[#94A0B8]">
              <span>Schema Inventory</span>
              <Table2 className="w-4 h-4 text-[#60A5FA]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-[#E6EAF2] tabular-nums">
                {stats.tables}
              </span>
              <span className="text-xs text-[#68758E]">tables · {stats.columns} cols</span>
            </div>
            <p className="mt-1 text-[11px] text-[#68758E]">
              {stats.fks} FKs · {stats.indexes} indexes · {stats.views} views · {stats.enums} enums
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#11151E] border border-[#252C3D]">
            <div className="flex items-center justify-between text-[11px] text-[#94A0B8]">
              <span>Sample Dataset & Queries</span>
              <Activity className="w-4 h-4 text-[#38BDF8]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-[#E6EAF2] tabular-nums">
                {stats.rows}
              </span>
              <span className="text-xs text-[#68758E]">rows · {stats.savedQueries} saved</span>
            </div>
            <p className="mt-1 text-[11px] text-[#68758E]">
              {stats.runs} query run(s) · avg {stats.avgMs}ms · {stats.queryErrors} errors
            </p>
          </div>

          <div className="p-4 rounded-lg bg-[#11151E] border border-[#252C3D]">
            <div className="flex items-center justify-between text-[11px] text-[#94A0B8]">
              <span>Security & Diagnostics</span>
              <Shield className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-bold font-mono text-[#E6EAF2] tabular-nums">
                {activePolicy.label.split(' ')[0]}
              </span>
              <span className="text-xs text-[#68758E]">active role</span>
            </div>
            <p className="mt-1 text-[11px] text-[#68758E]">
              {stats.connWarnings} conn warning(s) · {stats.logErrors} error log(s)
            </p>
          </div>
        </div>

        {/* Connections + Recent Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section className="rounded-lg bg-[#11151E] border border-[#252C3D] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-[#E6EAF2] flex items-center gap-2">
                <Plug className="w-4 h-4 text-[#60A5FA]" />
                Connection Profiles ({project.connections.length})
              </h2>
              <button
                type="button"
                onClick={() => onOpenWorkspace('connections')}
                className="text-[11px] font-medium text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
              >
                Manage
              </button>
            </div>
            {project.connections.length === 0 ? (
              <p className="text-xs text-[#68758E] py-4">No connection profiles configured yet.</p>
            ) : (
              <div className="space-y-2">
                {project.connections.map((conn) => {
                  const warns = checkConnectionSecurityWarnings(conn);
                  return (
                    <div
                      key={conn.id}
                      className="p-2.5 rounded-md bg-[#161B26] border border-[#252C3D] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-[#E6EAF2] truncate">
                            {conn.name}
                          </span>
                          <span className="font-mono text-[10px] uppercase text-[#94A0B8]">
                            {conn.engine}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-[#68758E] truncate">
                          {conn.engine === 'sqlite'
                            ? conn.database
                            : `${conn.host}:${conn.port}/${conn.database}`}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 text-[10.5px]">
                        {warns.length > 0 ? (
                          <span className="inline-flex items-center gap-1 text-[#F59E0B]">
                            <AlertTriangle className="w-3 h-3" />
                            {warns.length} warn
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#10B981]">
                            <CheckCircle2 className="w-3 h-3" />
                            OK
                          </span>
                        )}
                        <span className="text-[#68758E]">
                          {conn.lastTestStatus === 'simulated-ok' ? 'Validated' : conn.lastTestStatus === 'invalid' ? 'Invalid' : 'Configured'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="text-[10.5px] text-[#68758E]">
              Note: Browser mode validates profiles locally (simulated). Passwords are stripped from exports and backups.
            </p>
          </section>

          <section className="rounded-lg bg-[#11151E] border border-[#252C3D] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-[#E6EAF2] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#38BDF8]" />
                Recent Activity & Logs
              </h2>
              <button
                type="button"
                onClick={onOpenSeedGenerator}
                className="text-[11px] font-medium text-[#34D399] hover:text-[#6EE7B7] cursor-pointer"
              >
                Seed Sample Data
              </button>
            </div>
            <div className="space-y-1.5 font-mono text-[11px] max-h-60 overflow-y-auto">
              {recentLogs.length === 0 ? (
                <p className="text-xs font-sans text-[#68758E] py-4">No recent activity logged.</p>
              ) : (
                recentLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start gap-2 px-2 py-1.5 rounded bg-[#161B26]/60 border border-[#252C3D]/60"
                  >
                    <span className="text-[#68758E] shrink-0 tabular-nums">{entry.timestamp}</span>
                    <span
                      className={`uppercase text-[10px] font-semibold w-12 shrink-0 ${
                        entry.level === 'error'
                          ? 'text-[#EF4444]'
                          : entry.level === 'warning'
                            ? 'text-[#F59E0B]'
                            : entry.level === 'success'
                              ? 'text-[#10B981]'
                              : 'text-[#60A5FA]'
                      }`}
                    >
                      {entry.level}
                    </span>
                    <span className="text-[#C5CEE0] flex-1 break-words">{entry.message}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>

        {/* Automatic Backups & Recovery */}
        <section className="rounded-lg bg-[#11151E] border border-[#252C3D] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-[#E6EAF2] flex items-center gap-2">
                <Archive className="w-4 h-4 text-[#10B981]" />
                Automatic Backups & Recovery ({backups.length}/10 rolling points)
              </h2>
              <p className="text-[11px] text-[#94A0B8] mt-0.5">
                Snapshots are saved locally with connection passwords automatically removed. Pre-restore and pre-reset backups are captured automatically.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {backups.length > 0 && (
                confirmClearBackups ? (
                  <div className="flex items-center gap-2 px-2 py-1 rounded bg-[#EF4444]/10 border border-[#EF4444]/40 text-[11px]">
                    <span className="text-[#FECACA]">Clear all?</span>
                    <button
                      type="button"
                      onClick={() => {
                        onClearBackups();
                        setConfirmClearBackups(false);
                      }}
                      className="font-semibold text-[#EF4444] hover:underline cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearBackups(false)}
                      className="text-[#94A0B8] hover:text-[#E6EAF2] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmClearBackups(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#161B26] border border-[#252C3D] text-xs text-[#94A0B8] hover:text-[#EF4444] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear
                  </button>
                )
              )}
              <button
                type="button"
                onClick={onCreateBackup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#10B981] hover:bg-[#059669] text-xs font-semibold text-white cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                Create Backup Now
              </button>
            </div>
          </div>

          {backups.length === 0 ? (
            <div className="p-4 rounded-md bg-[#161B26] border border-[#252C3D] text-xs text-[#68758E]">
              No backups recorded yet. Click <strong className="text-[#E6EAF2]">Create Backup Now</strong> or edit your schema to capture an automatic restore point.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#252C3D] text-[10.5px] uppercase text-[#68758E]">
                    <th className="py-2 pr-3 font-medium">Project</th>
                    <th className="py-2 px-3 font-medium">Trigger</th>
                    <th className="py-2 px-3 font-medium">Contents</th>
                    <th className="py-2 px-3 font-medium">Created</th>
                    <th className="py-2 pl-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#252C3D]/50">
                  {backups.map((b) => (
                    <tr key={b.id} className="hover:bg-[#161B26]/60">
                      <td className="py-2 pr-3 font-medium text-[#E6EAF2]">
                        {b.projectName}{' '}
                        <span className="font-mono text-[10px] text-[#68758E]">
                          ({b.dialect})
                        </span>
                      </td>
                      <td className="py-2 px-3 font-mono text-[10.5px] uppercase text-[#94A0B8]">
                        {b.reason}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-[#94A0B8] tabular-nums">
                        {b.tableCount} tbl · {b.rowCount} rows
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-[#68758E] tabular-nums">
                        {new Date(b.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2 pl-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {confirmRestoreId === b.id ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  onRestoreBackup(b);
                                  setConfirmRestoreId(null);
                                }}
                                className="text-[11px] font-semibold text-[#F59E0B] hover:underline cursor-pointer"
                              >
                                Confirm Restore
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRestoreId(null)}
                                className="text-[11px] text-[#94A0B8] hover:text-[#E6EAF2] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreId(b.id)}
                              className="inline-flex items-center gap-1 text-[11px] text-[#F59E0B] hover:text-[#FCD34D] cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Restore
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const safe = b.projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'backup';
                              downloadTextFile(
                                `${safe}_backup_${b.createdAt.slice(0, 10)}.dbbuilder.json`,
                                JSON.stringify(b.snapshot, null, 2),
                                'application/json'
                              );
                              onNotify('Downloaded password-free backup JSON', 'success');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            JSON
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Workspace Role Policy & SQL GRANT Generator */}
        <section className="rounded-lg bg-[#11151E] border border-[#252C3D] p-4 grid grid-cols-1 xl:grid-cols-2 gap-5">
          <div className="space-y-3">
            <div>
              <h2 className="text-xs font-semibold text-[#E6EAF2] flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#F59E0B]" />
                Workspace Access Role Policy
              </h2>
              <p className="text-[11px] text-[#94A0B8] mt-0.5">
                Browser-side safety guardrails for this studio session (prevents accidental edits or destructive queries). Use the GRANT script on the right for server-enforced database RBAC.
              </p>
            </div>
            <div className="space-y-2">
              {WORKSPACE_ROLE_LIST.map((policy) => {
                const selected = policy.id === workspaceRole;
                return (
                  <button
                    key={policy.id}
                    type="button"
                    onClick={() => onChangeRole(policy.id)}
                    className={`w-full text-left p-3 rounded-md border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#3B82F6]/15 border-[#3B82F6]/50'
                        : 'bg-[#161B26] border-[#252C3D] hover:border-[#323B52]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#E6EAF2]">{policy.label}</span>
                      {selected && (
                        <span className="text-[10px] font-mono text-[#60A5FA] uppercase">Active</span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#94A0B8] mt-0.5">{policy.tagline}</p>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] font-mono text-[#68758E]">
                      <span className={policy.canEditSchema ? 'text-[#10B981]' : ''}>
                        Schema: {policy.canEditSchema ? 'RW' : 'RO'}
                      </span>
                      <span className={policy.canEditRows ? 'text-[#10B981]' : ''}>
                        Data: {policy.canEditRows ? 'RW' : 'RO'}
                      </span>
                      <span className={policy.canRunWriteSql ? 'text-[#10B981]' : ''}>
                        Write SQL: {policy.canRunWriteSql ? 'Yes' : 'No'}
                      </span>
                      <span className={policy.canRunDestructive ? 'text-[#F59E0B]' : ''}>
                        Destructive: {policy.canRunDestructive ? 'Confirm' : 'Blocked'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 flex flex-col">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold text-[#E6EAF2] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#60A5FA]" />
                  SQL GRANT / REVOKE Script Generator
                </h2>
                <p className="text-[11px] text-[#94A0B8] mt-0.5">
                  Generate least-privilege database role scripts tailored to {project.dialect.toUpperCase()}.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyToClipboard(grantSql);
                  onNotify(ok ? 'GRANT script copied' : 'Copy failed', ok ? 'success' : 'error');
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#161B26] border border-[#252C3D] text-[11px] text-[#E6EAF2] hover:border-[#3B82F6] cursor-pointer shrink-0"
              >
                <Copy className="w-3 h-3" />
                Copy
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10.5px] text-[#94A0B8] mb-1">Role Name</label>
                <input
                  type="text"
                  value={grantRoleName}
                  onChange={(e) => setGrantRoleName(e.target.value)}
                  className="w-full bg-[#161B26] border border-[#252C3D] rounded px-2.5 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
                />
              </div>
              <div>
                <label className="block text-[10.5px] text-[#94A0B8] mb-1">Privilege Preset</label>
                <select
                  value={grantPreset}
                  onChange={(e) =>
                    setGrantPreset(e.target.value as 'readonly' | 'readwrite' | 'admin')
                  }
                  className="w-full bg-[#161B26] border border-[#252C3D] rounded px-2.5 py-1.5 text-xs text-[#E6EAF2] outline-none"
                >
                  <option value="readonly">Read-Only (SELECT)</option>
                  <option value="readwrite">Read / Write (DML)</option>
                  <option value="admin">Admin (ALL)</option>
                </select>
              </div>
            </div>
            <div className="flex-1 min-h-[180px] rounded-md bg-[#0D1118] border border-[#252C3D] p-3 overflow-auto">
              <SqlHighlight code={grantSql} language="sql" showLineNumbers={false} />
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={() => onOpenWorkspace('export')}
                className="text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
              >
                Open Export Hub for Markdown / PDF Documentation →
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
