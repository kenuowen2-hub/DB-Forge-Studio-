import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Copy,
  Trash2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  Shield,
  ShieldAlert,
  Lock,
  Terminal,
  Plug,
  Info,
  FolderOpen,
  Loader2,
} from 'lucide-react';
import {
  DEFAULT_PORTS,
  createId,
  type ConnectionEngine,
  type ConnectionProfile,
} from '../types/schema';
import { buildConnectionUri, validateConnectionProfile } from '../utils/connectionUri';
import { copyToClipboard } from '../utils/download';
import { getDesktopBridge, isEngineSupportedNatively } from '../utils/desktopBridge';
import {
  desktopOpenSqliteDialog,
  desktopSavePassword,
  desktopTestConnection,
  isDesktopRuntime,
} from '../services/runtimeBridge';
import { checkConnectionSecurityWarnings } from '../utils/securityHelpers';

const ENGINE_OPTIONS: { id: ConnectionEngine; label: string }[] = [
  { id: 'postgres', label: 'PostgreSQL' },
  { id: 'mysql', label: 'MySQL' },
  { id: 'mariadb', label: 'MariaDB' },
  { id: 'sqlite', label: 'SQLite' },
  { id: 'mssql', label: 'SQL Server' },
  { id: 'oracle', label: 'Oracle' },
  { id: 'mongodb', label: 'MongoDB' },
  { id: 'redis', label: 'Redis' },
];

interface ConnectionsViewProps {
  connections: ConnectionProfile[];
  onChangeConnections: (next: ConnectionProfile[]) => void;
  onNotify: (title: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onLog: (
    level: 'info' | 'success' | 'warning' | 'error',
    message: string,
    durationMs?: number
  ) => void;
  canManageConnections?: boolean;
}

export const ConnectionsView: React.FC<ConnectionsViewProps> = ({
  connections,
  onChangeConnections,
  onNotify,
  onLog,
  canManageConnections = true,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(connections[0]?.id || null);
  const [search, setSearch] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testNotice, setTestNotice] = useState<{
    id: string;
    ok: boolean;
    message: string;
  } | null>(null);
  const desktopBridge = useMemo(() => getDesktopBridge(), []);

  const filtered = useMemo(
    () =>
      connections.filter(
        (c) =>
          c.name.toLowerCase().includes(search.trim().toLowerCase()) ||
          c.engine.toLowerCase().includes(search.trim().toLowerCase()) ||
          (c.group || '').toLowerCase().includes(search.trim().toLowerCase())
      ),
    [connections, search]
  );

  const selected = connections.find((c) => c.id === selectedId) || null;
  const validationErrors = useMemo(
    () => (selected ? validateConnectionProfile(selected) : []),
    [selected]
  );
  const securityWarnings = useMemo(
    () => (selected ? checkConnectionSecurityWarnings(selected) : []),
    [selected]
  );
  const generatedUri = useMemo(
    () => (selected ? buildConnectionUri(selected, !showPassword) : ''),
    [selected, showPassword]
  );

  const updateSelected = (patch: Partial<ConnectionProfile>) => {
    if (!selected || !canManageConnections) return;
    onChangeConnections(
      connections.map((c) => (c.id === selected.id ? { ...c, ...patch } : c))
    );
  };

  const addProfile = () => {
    if (!canManageConnections) return;
    const profile: ConnectionProfile = {
      id: createId('conn'),
      name: `New Connection ${connections.length + 1}`,
      engine: 'postgres',
      host: 'localhost',
      port: 5432,
      database: 'app_db',
      username: 'app_user',
      password: '',
      ssl: false,
      sshTunnel: false,
      readOnly: true,
      group: 'Development',
    };
    onChangeConnections([...connections, profile]);
    setSelectedId(profile.id);
    setTestNotice(null);
    setConfirmDeleteId(null);
    onNotify('Connection profile created', 'success');
  };

  const duplicateProfile = (profile: ConnectionProfile) => {
    if (!canManageConnections) return;
    const copy: ConnectionProfile = {
      ...profile,
      id: createId('conn'),
      name: `${profile.name} (Copy)`,
      password: '',
      lastTestStatus: undefined,
      lastTestedAt: undefined,
    };
    onChangeConnections([...connections, copy]);
    setSelectedId(copy.id);
    setConfirmDeleteId(null);
    onNotify('Connection profile duplicated (password cleared)', 'info');
  };

  const deleteProfile = (id: string) => {
    if (!canManageConnections) return;
    const next = connections.filter((c) => c.id !== id);
    onChangeConnections(next);
    if (selectedId === id) setSelectedId(next[0]?.id || null);
    setConfirmDeleteId(null);
    onNotify('Connection profile deleted', 'info');
  };

  const testConnection = async () => {
    if (!selected) return;
    const errors = validateConnectionProfile(selected);
    const ts = new Date().toISOString();
    if (errors.length > 0) {
      if (canManageConnections) {
        updateSelected({ lastTestedAt: ts, lastTestStatus: 'invalid' });
      }
      setTestNotice({
        id: selected.id,
        ok: false,
        message: `Configuration invalid: ${errors[0]}`,
      });
      onLog('error', `Connection test failed for "${selected.name}": ${errors[0]}`);
      return;
    }

    if ((isDesktopRuntime() || desktopBridge) && isEngineSupportedNatively(selected.engine)) {
      setTestingId(selected.id);
      setTestNotice(null);
      try {
        const result = (await desktopTestConnection(selected)) ?? (await desktopBridge!.testConnection(selected));
        if (result.ok && isDesktopRuntime() && selected.password) {
          void desktopSavePassword(selected.id, selected.password);
        }
        if (canManageConnections) {
          updateSelected({
            lastTestedAt: ts,
            lastTestStatus: result.ok ? 'simulated-ok' : 'invalid',
          });
        }
        setTestNotice({
          id: selected.id,
          ok: result.ok,
          message: result.message,
        });
        onLog(
          result.ok ? 'success' : 'error',
          `Live connection test for "${selected.name}" (${selected.engine}): ${result.message}`,
          result.latencyMs
        );
        onNotify(
          result.ok ? `Connected in ${result.latencyMs}ms` : 'Connection failed',
          result.ok ? 'success' : 'error'
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unexpected IPC connection error.';
        setTestNotice({ id: selected.id, ok: false, message: msg });
        onLog('error', `Live connection test error for "${selected.name}": ${msg}`);
        onNotify('Connection failed', 'error');
      } finally {
        setTestingId(null);
      }
      return;
    }

    if (canManageConnections) {
      updateSelected({ lastTestedAt: ts, lastTestStatus: 'simulated-ok' });
    }
    setTestNotice({
      id: selected.id,
      ok: true,
      message:
        desktopBridge && !isEngineSupportedNatively(selected.engine)
          ? `Configuration looks valid. Live desktop drivers are currently bundled for PostgreSQL, MySQL, MariaDB, SQL Server, and SQLite.`
          : 'Simulated validation passed. Live TCP and SQLite connections run automatically via the bundled Electron IPC bridge when built as a Windows desktop app.',
    });
    onLog(
      'success',
      `Simulated connection check passed for "${selected.name}" (${selected.engine}).`
    );
    onNotify('Simulated test passed (desktop build enables live sockets)', 'info');
  };

  const handleBrowseSqlite = async () => {
    if ((!isDesktopRuntime() && !desktopBridge) || !selected || !canManageConnections) return;
    try {
      const picked = await desktopOpenSqliteDialog();
      if (picked) {
        updateSelected({ database: picked });
        onNotify('Selected SQLite database file', 'info');
      }
    } catch {
      onNotify('Could not open file picker', 'error');
    }
  };

  return (
    <div className="flex-1 flex flex-col md:flex-row min-w-0 min-h-0 overflow-hidden bg-[#0B0E14]">
      {/* Left profiles list */}
      <div className="w-full md:w-[290px] max-h-56 md:max-h-none shrink-0 border-b md:border-b-0 md:border-r border-[#252C3D] bg-[#11151E]/60 flex flex-col">
        <div className="p-3 border-b border-[#252C3D] flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h1 className="text-xs font-semibold text-[#E6EAF2]">Connection Profiles</h1>
            <button
              type="button"
              disabled={!canManageConnections}
              onClick={addProfile}
              className="flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 rounded transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Plus className="w-3 h-3" />
              New
            </button>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#68758E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search connections"
              placeholder="Search profiles..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded pl-8 pr-2.5 py-1.5 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
          {filtered.map((conn) => {
            const active = conn.id === selectedId;
            const warns = checkConnectionSecurityWarnings(conn);
            return (
              <button
                key={conn.id}
                type="button"
                onClick={() => {
                  setSelectedId(conn.id);
                  setTestNotice(null);
                  setConfirmDeleteId(null);
                }}
                className={`w-full text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1D2432] border-[#3B82F6]/60'
                    : 'bg-[#161B26]/60 border-transparent hover:bg-[#161B26] hover:border-[#252C3D]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#E6EAF2] truncate">{conn.name}</span>
                  <span className="font-mono text-[10px] text-[#94A0B8] uppercase shrink-0">
                    {conn.engine}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-[11px] font-mono text-[#68758E] truncate">
                  <span className="truncate">
                    {conn.engine === 'sqlite'
                      ? conn.database
                      : `${conn.host}:${conn.port}/${conn.database}`}
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-2 text-[10px] text-[#68758E]">
                  <span>{conn.group || 'Ungrouped'}</span>
                  {conn.readOnly && <span>· Read-only</span>}
                  {conn.ssl && <span>· SSL</span>}
                  {conn.sshTunnel && <span>· SSH</span>}
                  {warns.length > 0 && (
                    <span className="text-[#F59E0B] ml-auto" title={warns[0]}>
                      {warns.length} warn
                    </span>
                  )}
                </div>
              </button>
            );
          })}
          {filtered.length === 0 && (
            <p className="text-xs text-[#68758E] text-center py-8">No matching profiles</p>
          )}
        </div>
      </div>

      {/* Right profile editor */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        {!selected ? (
          <div className="h-full flex flex-col items-center justify-center text-center">
            <Plug className="w-8 h-8 text-[#475569] mb-3" />
            <p className="text-sm font-semibold text-[#C5CEE0]">No connection selected</p>
            <p className="text-xs text-[#68758E] mt-1">
              Select a profile or create a new database connection.
            </p>
          </div>
        ) : (
          <div className="max-w-2xl mx-auto flex flex-col gap-5">
            {/* Desktop + security persistence notice */}
            <div className="flex items-start gap-2.5 p-3 rounded-md bg-[#161B26] border border-[#252C3D] text-xs text-[#94A0B8]">
              <Info className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
              <span>
                {desktopBridge
                  ? 'Desktop IPC bridge active. Native drivers are ready for PostgreSQL, MySQL, MariaDB, SQL Server, and SQLite. '
                  : 'Browser mode validates profiles locally (simulated). Live mysql2, pg, mssql, and better-sqlite3 sockets run in the desktop Electron app. '}
                <strong className="text-[#E6EAF2]">
                  Passwords are automatically stripped from exported project files and automated backups.
                </strong>
              </span>
            </div>

            {!canManageConnections && (
              <div className="flex items-center gap-2 p-2.5 rounded-md bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#FCD34D]">
                <Shield className="w-4 h-4 shrink-0" />
                <span>Your current workspace role has read-only access to connection profiles.</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#E6EAF2]">{selected.name}</h2>
                <p className="text-xs text-[#68758E] mt-0.5">
                  {ENGINE_OPTIONS.find((e) => e.id === selected.engine)?.label} profile ·{' '}
                  {selected.group || 'General'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!canManageConnections}
                  onClick={() => duplicateProfile(selected)}
                  className="px-2.5 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] disabled:opacity-40 bg-[#161B26] border border-[#252C3D] rounded transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  Duplicate
                </button>
                {confirmDeleteId === selected.id ? (
                  <div className="flex items-center gap-1.5 bg-[#EF4444]/10 border border-[#EF4444]/40 rounded px-2 py-1">
                    <span className="text-[11px] text-[#FECACA]">Delete?</span>
                    <button
                      type="button"
                      onClick={() => deleteProfile(selected.id)}
                      className="text-[11px] font-semibold text-[#EF4444] hover:underline cursor-pointer"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="text-[11px] text-[#94A0B8] hover:text-[#E6EAF2] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!canManageConnections}
                    onClick={() => setConfirmDeleteId(selected.id)}
                    className="p-1.5 text-[#94A0B8] hover:text-[#EF4444] disabled:opacity-40 bg-[#161B26] border border-[#252C3D] rounded transition-colors cursor-pointer disabled:cursor-not-allowed"
                    aria-label="Delete connection profile"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void testConnection()}
                  disabled={testingId === selected.id}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 rounded transition-colors whitespace-nowrap cursor-pointer"
                >
                  {testingId === selected.id && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  {testingId === selected.id ? 'Testing...' : 'Test Connection'}
                </button>
              </div>
            </div>

            {securityWarnings.length > 0 && (
              <div className="flex items-start gap-2.5 p-3 rounded-md bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#FCD34D]">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#F59E0B]" />
                <div className="space-y-1">
                  <div className="font-semibold">Security recommendations</div>
                  <ul className="list-disc list-inside text-[11px] text-[#FDE68A]/90 space-y-0.5">
                    {securityWarnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {testNotice && testNotice.id === selected.id && (
              <div
                className={`flex items-start gap-2.5 p-3 rounded-md border text-xs ${
                  testNotice.ok
                    ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#A7F3D0]'
                    : 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#FECACA]'
                }`}
              >
                {testNotice.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#10B981]" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#EF4444]" />
                )}
                <span>{testNotice.message}</span>
              </div>
            )}

            <fieldset
              disabled={!canManageConnections}
              className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-lg bg-[#11151E] border border-[#252C3D] disabled:opacity-75"
            >
              <div>
                <label className="block text-[11px] text-[#94A0B8] mb-1">Profile Name</label>
                <input
                  type="text"
                  value={selected.name}
                  onChange={(e) => updateSelected({ name: e.target.value })}
                  className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-1.5 text-xs text-[#E6EAF2] outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#94A0B8] mb-1">Group / Environment</label>
                <input
                  type="text"
                  value={selected.group || ''}
                  onChange={(e) => updateSelected({ group: e.target.value })}
                  placeholder="Production, Staging, Local..."
                  className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-1.5 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#94A0B8] mb-1">Database Engine</label>
                <select
                  value={selected.engine}
                  onChange={(e) => {
                    const engine = e.target.value as ConnectionEngine;
                    updateSelected({ engine, port: DEFAULT_PORTS[engine] });
                  }}
                  className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-1.5 text-xs text-[#E6EAF2] outline-none"
                >
                  {ENGINE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-[#94A0B8] mb-1">
                  {selected.engine === 'sqlite' ? 'File Path' : 'Database Name'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={selected.database}
                    onChange={(e) => updateSelected({ database: e.target.value })}
                    className="w-full min-w-0 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
                  />
                  {selected.engine === 'sqlite' && desktopBridge && (
                    <button
                      type="button"
                      onClick={() => void handleBrowseSqlite()}
                      className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded transition-colors whitespace-nowrap"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Browse
                    </button>
                  )}
                </div>
              </div>

              {selected.engine !== 'sqlite' && (
                <>
                  <div>
                    <label className="block text-[11px] text-[#94A0B8] mb-1">Host</label>
                    <input
                      type="text"
                      value={selected.host}
                      onChange={(e) => updateSelected({ host: e.target.value })}
                      className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A0B8] mb-1">Port</label>
                    <input
                      type="number"
                      value={selected.port}
                      onChange={(e) => updateSelected({ port: Number(e.target.value) })}
                      className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-1.5 font-mono text-xs text-[#E6EAF2] tabular-nums outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A0B8] mb-1">Username</label>
                    <input
                      type="text"
                      value={selected.username}
                      onChange={(e) => updateSelected({ username: e.target.value })}
                      className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-3 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#94A0B8] mb-1">Password (session only)</label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={selected.password}
                        onChange={(e) => updateSelected({ password: e.target.value })}
                        placeholder="Not exported to backups"
                        autoComplete="new-password"
                        className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded pl-3 pr-9 py-1.5 font-mono text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[#68758E] hover:text-[#E6EAF2]"
                      >
                        {showPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </fieldset>

            {/* Security toggles */}
            <fieldset disabled={!canManageConnections} className="grid grid-cols-1 sm:grid-cols-3 gap-3 disabled:opacity-75">
              <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#11151E] border border-[#252C3D] cursor-pointer text-xs text-[#E6EAF2]">
                <input
                  type="checkbox"
                  checked={selected.ssl}
                  onChange={(e) => updateSelected({ ssl: e.target.checked })}
                  className="accent-[#3B82F6]"
                />
                <Lock className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>SSL / TLS</span>
              </label>

              <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#11151E] border border-[#252C3D] cursor-pointer text-xs text-[#E6EAF2]">
                <input
                  type="checkbox"
                  checked={selected.sshTunnel}
                  onChange={(e) => updateSelected({ sshTunnel: e.target.checked })}
                  className="accent-[#3B82F6]"
                />
                <Terminal className="w-3.5 h-3.5 text-[#F59E0B]" />
                <span>SSH Tunnel</span>
              </label>

              <label className="flex items-center gap-2.5 p-3 rounded-lg bg-[#11151E] border border-[#252C3D] cursor-pointer text-xs text-[#E6EAF2]">
                <input
                  type="checkbox"
                  checked={selected.readOnly}
                  onChange={(e) => updateSelected({ readOnly: e.target.checked })}
                  className="accent-[#10B981]"
                />
                <Shield className="w-3.5 h-3.5 text-[#10B981]" />
                <span>Read-Only Mode</span>
              </label>
            </fieldset>

            {selected.sshTunnel && (
              <fieldset
                disabled={!canManageConnections}
                className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-lg bg-[#11151E] border border-[#252C3D] disabled:opacity-75"
              >
                <div>
                  <label className="block text-[11px] text-[#94A0B8] mb-1">SSH Bastion Host</label>
                  <input
                    type="text"
                    value={selected.sshHost || ''}
                    onChange={(e) => updateSelected({ sshHost: e.target.value })}
                    placeholder="bastion.example.com"
                    className="w-full bg-[#161B26] border border-[#252C3D] rounded px-2.5 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#94A0B8] mb-1">SSH Port</label>
                  <input
                    type="number"
                    value={selected.sshPort || 22}
                    onChange={(e) => updateSelected({ sshPort: Number(e.target.value) })}
                    className="w-full bg-[#161B26] border border-[#252C3D] rounded px-2.5 py-1.5 font-mono text-xs text-[#E6EAF2] tabular-nums outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#94A0B8] mb-1">SSH User</label>
                  <input
                    type="text"
                    value={selected.sshUser || ''}
                    onChange={(e) => updateSelected({ sshUser: e.target.value })}
                    placeholder="ubuntu"
                    className="w-full bg-[#161B26] border border-[#252C3D] rounded px-2.5 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
                  />
                </div>
              </fieldset>
            )}

            {/* Auto-generated URI */}
            <div className="p-4 rounded-lg bg-[#11151E] border border-[#252C3D] flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#94A0B8]">
                  Generated Connection URI ({showPassword ? 'unmasked' : 'masked'})
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={async () => {
                      const uri = buildConnectionUri(selected, true);
                      const ok = await copyToClipboard(uri);
                      onNotify(ok ? 'Masked URI copied to clipboard' : 'Copy failed', ok ? 'success' : 'error');
                    }}
                    className="flex items-center gap-1 text-[11px] font-medium text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    Copy Masked URI
                  </button>
                  {selected.password && (
                    <button
                      type="button"
                      onClick={async () => {
                        const uri = buildConnectionUri(selected, false);
                        const ok = await copyToClipboard(uri);
                        onNotify(
                          ok
                            ? 'Warning: Copied URI includes your plaintext password'
                            : 'Copy failed',
                          ok ? 'warning' : 'error'
                        );
                      }}
                      className="flex items-center gap-1 text-[11px] font-medium text-[#F59E0B] hover:text-[#FCD34D] cursor-pointer"
                    >
                      <Lock className="w-3 h-3" />
                      Copy With Password
                    </button>
                  )}
                </div>
              </div>
              <div className="p-2.5 rounded bg-[#0B0E14] border border-[#252C3D] font-mono text-xs text-[#86EFAC] break-all select-all">
                {generatedUri}
              </div>
              {validationErrors.length > 0 && (
                <p className="text-[11px] text-[#F59E0B]">{validationErrors.join(' ')}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
