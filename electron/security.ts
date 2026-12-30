import path from 'node:path';
import type { ConnectionProfile } from '../src/types/schema';
import type { SqlParam, SupportedNativeEngine } from '../src/types/electron';

export const SUPPORTED_NATIVE_ENGINES: ReadonlySet<SupportedNativeEngine> = new Set([
  'postgres',
  'mysql',
  'mariadb',
  'mssql',
  'sqlite',
]);

export const MAX_SQL_LENGTH = 256 * 1024;
export const DEFAULT_MAX_ROWS = 1000;
export const HARD_MAX_ROWS = 5000;
export const DEFAULT_TIMEOUT_MS = 15_000;
export const MIN_TIMEOUT_MS = 1_000;
export const MAX_TIMEOUT_MS = 120_000;

const ALLOWED_SQLITE_EXTENSIONS = new Set(['.db', '.sqlite', '.sqlite3', '.s3db', '.db3']);

export function isSupportedNativeEngine(engine: string): engine is SupportedNativeEngine {
  return SUPPORTED_NATIVE_ENGINES.has(engine as SupportedNativeEngine);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asBoundedString(value: unknown, maxLen: number): string | null {
  if (typeof value !== 'string') return null;
  if (value.length > maxLen) return null;
  return value;
}

export function validateIpcProfile(
  raw: unknown
): { ok: true; profile: ConnectionProfile } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Connection profile payload must be an object.' };
  }

  const id = asBoundedString(raw.id, 128)?.trim();
  const name = asBoundedString(raw.name, 200)?.trim() ?? '';
  const engine = asBoundedString(raw.engine, 32)?.trim();
  const host = asBoundedString(raw.host ?? '', 255)?.trim() ?? '';
  const database = asBoundedString(raw.database ?? '', 1024)?.trim() ?? '';
  const username = asBoundedString(raw.username ?? '', 255) ?? '';
  const password = asBoundedString(raw.password ?? '', 1024) ?? '';
  const ssl = Boolean(raw.ssl);
  const sshTunnel = Boolean(raw.sshTunnel);
  const readOnly = raw.readOnly !== false; // default safe read-only if omitted

  if (!id) return { ok: false, error: 'Connection profile ID is required.' };
  if (!engine || !isSupportedNativeEngine(engine)) {
    return {
      ok: false,
      error: `Native desktop driver is not available for engine "${engine || 'unknown'}". Supported: postgres, mysql, mariadb, mssql, sqlite.`,
    };
  }
  if (!database) {
    return {
      ok: false,
      error:
        engine === 'sqlite'
          ? 'SQLite database file path is required.'
          : 'Database name is required.',
    };
  }

  let port = 0;
  if (engine !== 'sqlite') {
    if (!host) return { ok: false, error: 'Database host is required.' };
    if (/[\s\0]/.test(host)) return { ok: false, error: 'Database host contains invalid characters.' };

    const rawPort = Number(raw.port);
    const defaultPort =
      engine === 'postgres' ? 5432 : engine === 'mssql' ? 1433 : 3306;
    port = Number.isFinite(rawPort) && rawPort > 0 ? Math.trunc(rawPort) : defaultPort;
    if (port < 1 || port > 65535) {
      return { ok: false, error: 'Port must be between 1 and 65535.' };
    }
  }

  return {
    ok: true,
    profile: {
      id,
      name: name || `${engine}:${database}`,
      engine,
      host,
      port,
      database,
      username,
      password,
      ssl,
      sshTunnel,
      readOnly,
      group: asBoundedString(raw.group ?? '', 100) ?? undefined,
    },
  };
}

export function validateSqlParams(raw: unknown): { ok: true; params: SqlParam[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, params: [] };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'Query parameters must be an array.' };
  }
  if (raw.length > 500) {
    return { ok: false, error: 'Too many query parameters (max 500).' };
  }
  const params: SqlParam[] = [];
  for (let i = 0; i < raw.length; i++) {
    const val = raw[i];
    if (
      val === null ||
      typeof val === 'string' ||
      typeof val === 'boolean' ||
      (typeof val === 'number' && Number.isFinite(val))
    ) {
      params.push(val);
    } else {
      return { ok: false, error: `Invalid parameter type at index ${i}.` };
    }
  }
  return { ok: true, params };
}

export function validateIpcQueryRequest(raw: unknown):
  | {
      ok: true;
      request: {
        profile: ConnectionProfile;
        sql: string;
        params: SqlParam[];
        maxRows: number;
        timeoutMs: number;
      };
    }
  | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Query request payload must be an object.' };
  }

  const profileResult = validateIpcProfile(raw.profile);
  if (!profileResult.ok) return profileResult;

  if (typeof raw.sql !== 'string') {
    return { ok: false, error: 'SQL statement must be a string.' };
  }
  const sql = raw.sql.trim();
  if (!sql) {
    return { ok: false, error: 'SQL statement cannot be empty.' };
  }
  if (sql.length > MAX_SQL_LENGTH) {
    return { ok: false, error: `SQL statement exceeds maximum length (${MAX_SQL_LENGTH} characters).` };
  }

  const paramsResult = validateSqlParams(raw.params);
  if (!paramsResult.ok) return paramsResult;

  const requestedRows = Number(raw.maxRows);
  const maxRows = Number.isFinite(requestedRows)
    ? Math.max(1, Math.min(HARD_MAX_ROWS, Math.trunc(requestedRows)))
    : DEFAULT_MAX_ROWS;

  const requestedTimeout = Number(raw.timeoutMs);
  const timeoutMs = Number.isFinite(requestedTimeout)
    ? Math.max(MIN_TIMEOUT_MS, Math.min(MAX_TIMEOUT_MS, Math.trunc(requestedTimeout)))
    : DEFAULT_TIMEOUT_MS;

  return {
    ok: true,
    request: {
      profile: profileResult.profile,
      sql,
      params: paramsResult.params,
      maxRows,
      timeoutMs,
    },
  };
}

/**
 * Strips SQL comments and replaces quoted string literal bodies with spaces
 * so keyword/semicolon scanning cannot be fooled by comments or string values.
 */
export function stripSqlCommentsAndLiterals(sql: string): string {
  let out = '';
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Line comment --
    if (ch === '-' && next === '-') {
      while (i < len && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }

    // Line comment # (MySQL)
    if (ch === '#') {
      while (i < len && sql[i] !== '\n') i++;
      out += ' ';
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(sql[i] === '*' && sql[i + 1] === '/')) i++;
      i += 2;
      out += ' ';
      continue;
    }

    // Single-quoted string literal
    if (ch === "'") {
      i++;
      while (i < len) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
          continue;
        }
        if (sql[i] === '\\' && i + 1 < len) {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          i++;
          break;
        }
        i++;
      }
      out += " '' ";
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      i++;
      while (i < len) {
        if (sql[i] === '"' && sql[i + 1] === '"') {
          i += 2;
          continue;
        }
        if (sql[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      out += ' ident ';
      continue;
    }

    // Backtick identifier
    if (ch === '`') {
      i++;
      while (i < len && sql[i] !== '`') i++;
      i++;
      out += ' ident ';
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

export function splitSqlStatements(sql: string): string[] {
  const cleaned = stripSqlCommentsAndLiterals(sql);
  return cleaned
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function hasMultipleStatements(sql: string): boolean {
  return splitSqlStatements(sql).length > 1;
}

export function classifySqlStatement(
  sql: string
): 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'DDL' {
  const statements = splitSqlStatements(sql);
  const first = (statements[0] || '').toUpperCase();
  const keyword = first.match(/^([A-Z_]+)/)?.[1] || '';

  if (
    keyword === 'SELECT' ||
    keyword === 'WITH' ||
    keyword === 'SHOW' ||
    keyword === 'DESCRIBE' ||
    keyword === 'DESC' ||
    keyword === 'EXPLAIN' ||
    keyword === 'PRAGMA' ||
    keyword === 'VALUES'
  ) {
    return 'SELECT';
  }
  if (keyword === 'INSERT' || keyword === 'REPLACE') return 'INSERT';
  if (keyword === 'UPDATE') return 'UPDATE';
  if (keyword === 'DELETE') return 'DELETE';
  return 'DDL';
}

const READ_ONLY_ALLOWED_START = /^(SELECT|WITH|SHOW|DESCRIBE|DESC|EXPLAIN|VALUES|PRAGMA)\b/;
const READ_ONLY_FORBIDDEN_ANYWHERE =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|REPLACE|MERGE|GRANT|REVOKE|ATTACH|DETACH|VACUUM|REINDEX|EXEC|EXECUTE|CALL|COPY|LOAD\s+DATA|INTO\s+OUTFILE|INTO\s+DUMPFILE|SET\s+GLOBAL|SET\s+SESSION)\b/;

export function isReadOnlySqlAllowed(sql: string): { allowed: boolean; reason?: string } {
  const statements = splitSqlStatements(sql);
  if (statements.length === 0) {
    return { allowed: false, reason: 'No executable SQL statement found.' };
  }

  for (const stmt of statements) {
    const upper = stmt.toUpperCase();
    if (!READ_ONLY_ALLOWED_START.test(upper)) {
      const kw = upper.match(/^([A-Z_]+)/)?.[1] || 'Statement';
      return {
        allowed: false,
        reason: `Blocked "${kw}" because Read-Only Safety Mode is enabled for this connection.`,
      };
    }

    // Disallow mutating PRAGMA assignments such as PRAGMA user_version = 2
    if (/^PRAGMA\b/.test(upper) && upper.includes('=')) {
      return {
        allowed: false,
        reason: 'Blocked mutating PRAGMA statement because Read-Only Safety Mode is enabled.',
      };
    }

    // Disallow writable CTEs / SELECT ... INTO / embedded writes
    if (READ_ONLY_FORBIDDEN_ANYWHERE.test(upper)) {
      return {
        allowed: false,
        reason: 'Blocked write or administrative keyword because Read-Only Safety Mode is enabled.',
      };
    }

    if (/^SELECT\b/.test(upper) && /\bINTO\b/.test(upper)) {
      return {
        allowed: false,
        reason: 'Blocked SELECT ... INTO because Read-Only Safety Mode is enabled.',
      };
    }
  }

  return { allowed: true };
}

export function isAllowedSqlitePath(
  rawPath: string,
  userDataDir: string,
  approvedPaths: ReadonlySet<string>
): { allowed: boolean; resolved?: string; reason?: string } {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'SQLite file path is empty.' };
  }
  if (trimmed.includes('\0')) {
    return { allowed: false, reason: 'SQLite file path contains invalid null bytes.' };
  }
  if (trimmed === ':memory:') {
    return { allowed: true, resolved: ':memory:' };
  }

  const resolved = path.resolve(trimmed);
  const ext = path.extname(resolved).toLowerCase();

  if (approvedPaths.has(resolved)) {
    return { allowed: true, resolved };
  }

  if (!ALLOWED_SQLITE_EXTENSIONS.has(ext)) {
    return {
      allowed: false,
      reason: `SQLite file must use a standard extension (.db, .sqlite, .sqlite3) or be selected via the Browse dialog.`,
    };
  }

  const normalizedBase = path.resolve(userDataDir);
  if (resolved.startsWith(normalizedBase + path.sep)) {
    return { allowed: true, resolved };
  }

  return {
    allowed: false,
    reason:
      'For security, select local SQLite files outside the app data folder using the Browse button.',
  };
}

export function isAllowedSenderUrl(senderUrl: string, devOrigin?: string): boolean {
  if (!senderUrl) return false;
  try {
    const parsed = new URL(senderUrl);
    if (parsed.protocol === 'file:') {
      return true;
    }
    if (devOrigin) {
      const allowed = new URL(devOrigin);
      return parsed.origin === allowed.origin;
    }
    return false;
  } catch {
    return false;
  }
}

export function sanitizeDbError(err: unknown, secrets: string[] = []): string {
  let message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : 'Unknown database error';

  // Redact URI-style credentials (e.g., postgres://user:pass@host)
  message = message.replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^:\s/]+:)[^@\s]+(@)/g, '$1********$2');

  // Redact explicit connection secrets
  for (const secret of secrets) {
    if (secret && secret.length >= 3) {
      message = message.split(secret).join('********');
    }
  }

  if (message.length > 600) {
    message = `${message.slice(0, 597)}...`;
  }
  return message;
}

export function serializeCellValue(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(value)) {
    return `<BLOB ${value.length}B>`;
  }
  if (value instanceof Uint8Array) {
    return `<BLOB ${value.byteLength}B>`;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
