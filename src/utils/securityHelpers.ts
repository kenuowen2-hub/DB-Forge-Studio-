import type { ConnectionProfile, DatabaseProject, RowRecord } from '../types/schema';

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel cells starting with =, +, -, @, tab, CR)
 * and applies RFC 4180 quoting for commas, quotes, and newlines.
 */
export function neutralizeFormulaCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.length === 0) return '';
  const first = str[0];
  if (first === '=' || first === '+' || first === '-' || first === '@' || first === '\t' || first === '\r') {
    // Allow plain negative numbers like -42 or -3.14 so numeric columns remain usable
    if (first === '-' && /^-?\d+(?:\.\d+)?$/.test(str)) {
      return str;
    }
    return `'${str}`;
  }
  return str;
}

export function escapeCsvCell(value: unknown): string {
  const safe = neutralizeFormulaCell(value);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildSafeCsv(headers: string[], rows: RowRecord[]): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const bodyLines = rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(','));
  return [headerLine, ...bodyLines].join('\n');
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Strips plaintext passwords from connection profiles prior to file export,
 * automated backups, or project sharing.
 */
export function stripConnectionSecrets(connections: ConnectionProfile[]): ConnectionProfile[] {
  return connections.map((c) => ({
    ...c,
    password: '',
  }));
}

export function sanitizeProjectForStorage(
  project: DatabaseProject,
  includePasswords = false
): DatabaseProject {
  if (includePasswords) return project;
  return {
    ...project,
    connections: stripConnectionSecrets(project.connections),
  };
}

export function isLocalHost(host: string): boolean {
  const h = host.trim().toLowerCase();
  return h === '' || h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.local');
}

export function checkConnectionSecurityWarnings(profile: ConnectionProfile): string[] {
  const warnings: string[] = [];
  if (profile.engine === 'sqlite') return warnings;

  if (!isLocalHost(profile.host) && !profile.ssl) {
    warnings.push('SSL/TLS is disabled for a non-local host. Credentials and query data may travel unencrypted.');
  }
  if (!profile.readOnly && /prod|production/i.test(`${profile.group || ''} ${profile.name}`)) {
    warnings.push('Read-Only Safety Mode is disabled on a profile labeled as Production.');
  }
  if (/^(root|sa|admin|postgres)$/i.test(profile.username.trim())) {
    warnings.push(`Using privileged account "${profile.username}". Prefer a least-privilege role for daily queries.`);
  }
  return warnings;
}

export interface DestructiveSqlAssessment {
  isDestructive: boolean;
  reasons: string[];
}

/**
 * Strips comments and single-quoted string literals before checking for destructive DDL/DML.
 */
function stripCommentsAndStringsForSafety(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, ' ')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/'(?:''|[^'])*'/g, "''");
}

export function assessDestructiveSql(rawSql: string): DestructiveSqlAssessment {
  const cleaned = stripCommentsAndStringsForSafety(rawSql).trim();
  const reasons: string[] = [];
  if (!cleaned) return { isDestructive: false, reasons };

  const upper = cleaned.toUpperCase();
  if (/\bDROP\s+(TABLE|DATABASE|SCHEMA|VIEW|INDEX|TYPE)\b/.test(upper)) {
    reasons.push('Contains a DROP statement that permanently deletes database objects or data.');
  }
  if (/\bTRUNCATE\s+(TABLE\s+)?\w+/.test(upper)) {
    reasons.push('Contains TRUNCATE, which removes all rows from a table without rollback.');
  }
  if (/\bALTER\s+TABLE\b[\s\S]*\bDROP\s+(COLUMN|CONSTRAINT)\b/.test(upper)) {
    reasons.push('Contains ALTER TABLE ... DROP, which removes columns or constraints.');
  }
  const statements = upper
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const stmt of statements) {
    if (/^DELETE\s+FROM\b/.test(stmt) && !/\bWHERE\b/.test(stmt)) {
      reasons.push('Contains DELETE FROM without a WHERE clause (removes every row).');
    }
    if (/^UPDATE\b/.test(stmt) && !/\bWHERE\b/.test(stmt)) {
      reasons.push('Contains UPDATE without a WHERE clause (modifies every row).');
    }
  }

  return { isDestructive: reasons.length > 0, reasons: Array.from(new Set(reasons)) };
}
