import type { RowRecord, SchemaColumn, SchemaTable } from '../types/schema';

export interface ParsedTabularData {
  format: 'csv' | 'json';
  headers: string[];
  rows: Record<string, string | number | boolean | null>[];
  delimiter?: string;
}

export interface MappedImportResult {
  rows: RowRecord[];
  coercedCount: number;
  skippedEmptyCount: number;
}

function detectDelimiter(headerLine: string): string {
  const candidates = [',', ';', '\t'];
  let best = ',';
  let bestCount = -1;
  for (const delim of candidates) {
    let inQuotes = false;
    let count = 0;
    for (let i = 0; i < headerLine.length; i++) {
      const ch = headerLine[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes && ch === delim) {
        count++;
      }
    }
    if (count > bestCount) {
      bestCount = count;
      best = delim;
    }
  }
  return best;
}

/**
 * RFC-4180-compatible CSV/TSV parser supporting quoted fields, embedded commas,
 * escaped quotes (""), and CRLF/LF newlines inside quotes.
 */
export function parseCsvRecords(input: string, explicitDelimiter?: string): ParsedTabularData {
  const normalized = input.replace(/^\uFEFF/, '').trim();
  if (!normalized) {
    return { format: 'csv', headers: [], rows: [], delimiter: explicitDelimiter ?? ',' };
  }

  const firstNewline = normalized.search(/\r?\n/);
  const firstLine = firstNewline === -1 ? normalized : normalized.slice(0, firstNewline);
  const delimiter = explicitDelimiter ?? detectDelimiter(firstLine);

  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const next = normalized[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell);
  matrix.push(row);

  const nonEmptyRows = matrix.filter((r) => r.some((v) => v.trim() !== ''));
  if (nonEmptyRows.length === 0) {
    return { format: 'csv', headers: [], rows: [], delimiter };
  }

  const headers = nonEmptyRows[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
  const rows: Record<string, string | number | boolean | null>[] = nonEmptyRows
    .slice(1)
    .map((cells) => {
      const rec: Record<string, string | number | boolean | null> = {};
      headers.forEach((h, idx) => {
        rec[h] = cells[idx] !== undefined ? cells[idx].trim() : null;
      });
      return rec;
    });

  return { format: 'csv', headers, rows, delimiter };
}

/**
 * Parses a JSON array of objects (or wrapped `{ rows: [...] }` / `{ data: [...] }`)
 * into normalized headers and flat scalar rows.
 */
export function parseJsonRecords(input: string): ParsedTabularData {
  const cleaned = input.replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return { format: 'json', headers: [], rows: [] };
  }

  const parsed: unknown = JSON.parse(cleaned);
  let arrayData: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    arrayData = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.rows)) arrayData = obj.rows;
    else if (Array.isArray(obj.data)) arrayData = obj.data;
    else arrayData = [obj];
  }

  if (!arrayData || arrayData.length === 0) {
    return { format: 'json', headers: [], rows: [] };
  }

  const headerSet = new Set<string>();
  const rows: Record<string, string | number | boolean | null>[] = [];

  for (const item of arrayData) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const rec: Record<string, string | number | boolean | null> = {};
    for (const [k, v] of Object.entries(obj)) {
      headerSet.add(k);
      if (v === null || v === undefined) rec[k] = null;
      else if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') rec[k] = v;
      else rec[k] = JSON.stringify(v);
    }
    rows.push(rec);
  }

  return {
    format: 'json',
    headers: Array.from(headerSet),
    rows,
  };
}

export function autoDetectAndParseData(
  input: string,
  fileName?: string
): ParsedTabularData {
  const trimmed = input.trim();
  const ext = fileName?.toLowerCase().split('.').pop();
  if (ext === 'json' || (!ext && (trimmed.startsWith('[') || trimmed.startsWith('{')))) {
    return parseJsonRecords(trimmed);
  }
  return parseCsvRecords(trimmed);
}

/**
 * Matches source field names to target table columns case-insensitively and ignoring underscores/spaces.
 */
export function buildDefaultColumnMapping(
  sourceHeaders: string[],
  table: SchemaTable
): Record<string, string> {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const byNorm = new Map(table.columns.map((c) => [norm(c.name), c.name]));
  const mapping: Record<string, string> = {};
  for (const h of sourceHeaders) {
    mapping[h] = byNorm.get(norm(h)) ?? '';
  }
  return mapping;
}

export function coerceValueForColumn(
  raw: string | number | boolean | null | undefined,
  col: SchemaColumn
): string | number | boolean | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (t === '' || t.toUpperCase() === 'NULL') return null;
    if (col.type === 'BOOLEAN') {
      const lower = t.toLowerCase();
      if (['true', '1', 'yes', 'y', 't'].includes(lower)) return true;
      if (['false', '0', 'no', 'n', 'f'].includes(lower)) return false;
      return null;
    }
    if (col.type === 'INT' || col.type === 'BIGINT') {
      const n = Number(t.replace(/,/g, ''));
      return Number.isFinite(n) ? Math.trunc(n) : t;
    }
    if (col.type === 'DECIMAL') {
      const n = Number(t.replace(/[$,]/g, ''));
      return Number.isFinite(n) ? n : t;
    }
    return t;
  }
  if (col.type === 'BOOLEAN') return Boolean(raw);
  if (col.type === 'INT' || col.type === 'BIGINT') {
    const n = Number(raw);
    return Number.isFinite(n) ? Math.trunc(n) : String(raw);
  }
  if (col.type === 'DECIMAL') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : String(raw);
  }
  return raw;
}

export function applyColumnMapping(
  parsed: ParsedTabularData,
  table: SchemaTable,
  mapping: Record<string, string>
): MappedImportResult {
  const colByName = new Map(table.columns.map((c) => [c.name, c]));
  const outRows: RowRecord[] = [];
  let coercedCount = 0;
  let skippedEmptyCount = 0;

  for (const rawRow of parsed.rows) {
    const next: RowRecord = {};
    for (const c of table.columns) {
      next[c.name] = null;
    }
    let hasValue = false;

    for (const [sourceHeader, targetColName] of Object.entries(mapping)) {
      if (!targetColName) continue;
      const col = colByName.get(targetColName);
      if (!col) continue;
      const rawVal = rawRow[sourceHeader];
      const coerced = coerceValueForColumn(rawVal, col);
      if (coerced !== rawVal && rawVal !== null && rawVal !== undefined && rawVal !== '') {
        coercedCount++;
      }
      if (coerced !== null && coerced !== '') {
        hasValue = true;
      }
      next[targetColName] = coerced;
    }

    if (hasValue) {
      outRows.push(next);
    } else {
      skippedEmptyCount++;
    }
  }

  return { rows: outRows, coercedCount, skippedEmptyCount };
}
