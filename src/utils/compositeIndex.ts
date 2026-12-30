import { quoteIdent } from '../compilers/sqlCompiler';
import type {
  CanonicalSchema,
  SchemaColumn,
  SchemaIndex,
  SchemaTable,
  SqlDialect,
} from '../types/schema';

export type IndexQueryPattern =
  | 'equality_sort'
  | 'equality_range'
  | 'covering_lookup'
  | 'unique_composite'
  | 'fk_join';

export interface IndexPatternPreset {
  id: IndexQueryPattern;
  label: string;
  description: string;
  exampleSql: string;
  suggestUnique: boolean;
  suggestType: 'BTREE' | 'HASH' | 'GIN';
}

export const INDEX_QUERY_PATTERNS: IndexPatternPreset[] = [
  {
    id: 'equality_sort',
    label: 'Equality + Sort',
    description: 'Filter by an ID or status column, then sort by a date or sequence column.',
    exampleSql: 'WHERE tenant_id = ? ORDER BY created_at DESC',
    suggestUnique: false,
    suggestType: 'BTREE',
  },
  {
    id: 'equality_range',
    label: 'Equality + Range',
    description: 'Place exact-match columns first and range/amount filters last (ESR rule).',
    exampleSql: 'WHERE account_id = ? AND posted_at >= ?',
    suggestUnique: false,
    suggestType: 'BTREE',
  },
  {
    id: 'covering_lookup',
    label: 'Multi-Column Lookup',
    description: 'Optimize lookups filtering on 2–4 columns together for index-only scans.',
    exampleSql: 'WHERE status = ? AND currency = ?',
    suggestUnique: false,
    suggestType: 'BTREE',
  },
  {
    id: 'unique_composite',
    label: 'Unique Composite Key',
    description: 'Prevent duplicate combinations across multiple columns (e.g., user + slug).',
    exampleSql: 'UNIQUE (customer_id, account_number)',
    suggestUnique: true,
    suggestType: 'BTREE',
  },
  {
    id: 'fk_join',
    label: 'FK Join Accelerator',
    description: 'Index foreign key column(s) to speed up JOINs and ON DELETE cascades.',
    exampleSql: 'JOIN parent ON child.parent_id = parent.id',
    suggestUnique: false,
    suggestType: 'BTREE',
  },
];

export interface IndexHint {
  severity: 'good' | 'warning' | 'info';
  title: string;
  detail: string;
}

export interface IndexRecommendation {
  id: string;
  title: string;
  reason: string;
  pattern: IndexQueryPattern;
  columns: string[];
  directions: ('ASC' | 'DESC')[];
  unique: boolean;
  type: 'BTREE' | 'HASH' | 'GIN';
}

export interface IndexDraft {
  name: string;
  columns: string[];
  columnDirections: ('ASC' | 'DESC')[];
  unique: boolean;
  type: 'BTREE' | 'HASH' | 'GIN';
  whereClause: string;
}

export function buildAutoIndexName(
  tableName: string,
  columns: string[],
  unique: boolean
): string {
  const prefix = unique ? 'uidx' : 'idx';
  const cleanTable = tableName.toLowerCase().replace(/[^a-z0-9_]+/g, '_');
  const colSlug = columns
    .slice(0, 4)
    .map((c) => c.toLowerCase().replace(/[^a-z0-9_]+/g, '_'))
    .join('_');
  const base = `${prefix}_${cleanTable}_${colSlug || 'col'}`;
  return base.slice(0, 60);
}

export function compileIndexPreviewSql(
  tableName: string,
  draft: IndexDraft,
  dialect: SqlDialect
): string {
  if (draft.columns.length === 0) {
    return '-- Select one or more columns to preview CREATE INDEX SQL';
  }
  const q = (n: string) => quoteIdent(n, dialect);
  const idxName = draft.name.trim() || buildAutoIndexName(tableName, draft.columns, draft.unique);
  const uniqueKw = draft.unique ? 'UNIQUE ' : '';
  const usingClause =
    dialect === 'postgres' && draft.type !== 'BTREE' ? ` USING ${draft.type}` : '';
  const colExprs = draft.columns.map((c, i) => {
    const dir = draft.columnDirections[i] || 'ASC';
    return dir === 'DESC' && draft.type === 'BTREE' ? `${q(c)} DESC` : q(c);
  });
  const supportsPartial =
    dialect === 'postgres' || dialect === 'sqlite' || dialect === 'mssql';
  const cleanWhere = draft.whereClause.trim().replace(/^WHERE\s+/i, '');
  const whereClause = supportsPartial && cleanWhere ? ` WHERE ${cleanWhere}` : '';
  return `CREATE ${uniqueKw}INDEX ${q(idxName)} ON ${q(tableName)}${usingClause} (${colExprs.join(', ')})${whereClause};`;
}

function isDateOrNumericRangeCol(col: SchemaColumn): boolean {
  const n = col.name.toLowerCase();
  if (col.type === 'DATE' || col.type === 'DATETIME' || col.type === 'TIMESTAMP') return true;
  if (/(amount|balance|price|total|score|count|rating|size|age|qty|quantity)$/.test(n)) return true;
  return false;
}

function isStatusOrEqualityCol(col: SchemaColumn): boolean {
  const n = col.name.toLowerCase();
  return Boolean(
    col.enumName ||
      col.type === 'BOOLEAN' ||
      /(status|state|type|kind|role|currency|country|tenant_id|org_id|_id)$/.test(n)
  );
}

/**
 * Generates contextual, deduplicated composite index recommendations for a table
 * using its foreign keys, timestamp/date columns, and status/enum columns.
 */
export function recommendCompositeIndexes(
  table: SchemaTable,
  schema: CanonicalSchema
): IndexRecommendation[] {
  const recs: IndexRecommendation[] = [];
  const existingKeys = new Set(
    table.indexes.map((i) => i.columns.map((c) => c.toLowerCase()).join(','))
  );
  const fkCols = schema.foreignKeys
    .filter((fk) => fk.sourceTableId === table.id)
    .map((fk) => fk.sourceColumn);

  const dateCols = table.columns.filter((c) =>
    ['DATE', 'DATETIME', 'TIMESTAMP'].includes(c.type)
  );
  const statusCols = table.columns.filter(
    (c) =>
      !c.primaryKey &&
      (Boolean(c.enumName) || /(status|state|type|category|role|currency|active)$/.test(c.name.toLowerCase()))
  );
  const jsonCols = table.columns.filter((c) => c.type === 'JSON');

  const pushIfNew = (rec: Omit<IndexRecommendation, 'id'>) => {
    const key = rec.columns.map((c) => c.toLowerCase()).join(',');
    if (rec.columns.length === 0 || existingKeys.has(key)) return;
    if (recs.some((r) => r.columns.map((c) => c.toLowerCase()).join(',') === key)) return;
    recs.push({ ...rec, id: `rec_${rec.columns.join('_')}` });
  };

  // FK + Timestamp (classic timeline/ledger query)
  for (const fkCol of fkCols) {
    if (dateCols.length > 0) {
      pushIfNew({
        title: `${fkCol} + ${dateCols[0].name} DESC`,
        reason: `Speeds up recent-first lookups filtered by ${fkCol}.`,
        pattern: 'equality_sort',
        columns: [fkCol, dateCols[0].name],
        directions: ['ASC', 'DESC'],
        unique: false,
        type: 'BTREE',
      });
    }
    if (statusCols.length > 0) {
      pushIfNew({
        title: `${fkCol} + ${statusCols[0].name}`,
        reason: `Accelerates filtered JOINs and status counts per ${fkCol}.`,
        pattern: 'covering_lookup',
        columns: [fkCol, statusCols[0].name],
        directions: ['ASC', 'ASC'],
        unique: false,
        type: 'BTREE',
      });
    }
    // Single FK index if completely unindexed
    const hasLeadIdx = table.indexes.some((i) => i.columns[0] === fkCol);
    const colObj = table.columns.find((c) => c.name === fkCol);
    if (!hasLeadIdx && colObj && !colObj.primaryKey && !colObj.unique) {
      pushIfNew({
        title: `Index FK ${fkCol}`,
        reason: 'Prevents full table scans during JOINs and ON DELETE cascades.',
        pattern: 'fk_join',
        columns: [fkCol],
        directions: ['ASC'],
        unique: false,
        type: 'BTREE',
      });
    }
  }

  // Status + Timestamp (dashboard / queue polling)
  if (statusCols.length > 0 && dateCols.length > 0) {
    pushIfNew({
      title: `${statusCols[0].name} + ${dateCols[0].name} DESC`,
      reason: 'Optimizes admin queues and dashboards filtering by state sorted newest first.',
      pattern: 'equality_sort',
      columns: [statusCols[0].name, dateCols[0].name],
      directions: ['ASC', 'DESC'],
      unique: false,
      type: 'BTREE',
    });
  }

  // JSON GIN index hint
  if (jsonCols.length > 0) {
    pushIfNew({
      title: `GIN index on ${jsonCols[0].name}`,
      reason: 'Enables fast JSONB key/value containment queries on PostgreSQL.',
      pattern: 'covering_lookup',
      columns: [jsonCols[0].name],
      directions: ['ASC'],
      unique: false,
      type: 'GIN',
    });
  }

  return recs.slice(0, 5);
}

/**
 * Evaluates a composite index draft against B-Tree leftmost-prefix rules,
 * dialect constraints, and existing table indexes.
 */
export function analyzeCompositeIndexDraft(
  table: SchemaTable,
  draft: IndexDraft,
  dialect: SqlDialect
): IndexHint[] {
  const hints: IndexHint[] = [];
  if (draft.columns.length === 0) {
    hints.push({
      severity: 'info',
      title: 'Select columns to begin',
      detail: 'Add 1–4 columns in query filter order (equality columns first, range/sort last).',
    });
    return hints;
  }

  const colMap = new Map(table.columns.map((c) => [c.name, c]));
  const selectedCols = draft.columns.map((n) => colMap.get(n)).filter(Boolean) as SchemaColumn[];

  // Exact duplicate check
  const key = draft.columns.map((c) => c.toLowerCase()).join(',');
  const exactDup = table.indexes.find(
    (i) => i.columns.map((c) => c.toLowerCase()).join(',') === key
  );
  if (exactDup) {
    hints.push({
      severity: 'warning',
      title: `Duplicates "${exactDup.name}"`,
      detail: 'An index on these exact columns and order already exists on this table.',
    });
  } else {
    // Prefix overlap check
    const prefixMatch = table.indexes.find((i) => {
      if (i.columns.length <= draft.columns.length) return false;
      return draft.columns.every(
        (c, idx) => i.columns[idx]?.toLowerCase() === c.toLowerCase()
      );
    });
    if (prefixMatch) {
      hints.push({
        severity: 'warning',
        title: `Already covered by leftmost prefix of "${prefixMatch.name}"`,
        detail: `(${prefixMatch.columns.join(', ')}) already serves queries on (${draft.columns.join(', ')}).`,
      });
    }
  }

  // Name collision check
  const effectiveName = draft.name.trim() || buildAutoIndexName(table.name, draft.columns, draft.unique);
  if (table.indexes.some((i) => i.name.toLowerCase() === effectiveName.toLowerCase())) {
    hints.push({
      severity: 'warning',
      title: 'Index name already exists',
      detail: `Rename "${effectiveName}" to avoid a CREATE INDEX collision.`,
    });
  }

  // Leftmost-prefix / ESR rule check
  if (selectedCols.length >= 2 && draft.type === 'BTREE') {
    const firstRangeIdx = selectedCols.findIndex((c) => isDateOrNumericRangeCol(c));
    const trailingEquality =
      firstRangeIdx >= 0
        ? selectedCols.slice(firstRangeIdx + 1).find((c) => isStatusOrEqualityCol(c))
        : undefined;
    if (firstRangeIdx >= 0 && trailingEquality) {
      hints.push({
        severity: 'warning',
        title: 'Consider moving equality column before range/date column',
        detail: `Place "${trailingEquality.name}" before "${selectedCols[firstRangeIdx].name}" so B-Tree range scans stay narrow (ESR rule).`,
      });
    } else if (firstRangeIdx === selectedCols.length - 1 || firstRangeIdx === -1) {
      hints.push({
        severity: 'good',
        title: 'Optimal B-Tree column ordering',
        detail: `Serves leftmost-prefix queries on (${draft.columns[0]}) and full (${draft.columns.join(', ')}) lookups.`,
      });
    }
  }

  // Index width warning
  if (draft.columns.length > 4) {
    hints.push({
      severity: 'warning',
      title: 'Wide composite index (>4 columns)',
      detail: 'Wide indexes increase write latency and storage. Keep only columns required by hot queries.',
    });
  }

  // BLOB/TEXT warning
  const lobCol = selectedCols.find((c) => c.type === 'BLOB' || c.type === 'TEXT');
  if (lobCol && draft.type !== 'GIN') {
    hints.push({
      severity: 'warning',
      title: `Large column "${lobCol.name}" (${lobCol.type})`,
      detail: 'Standard BTREE/HASH indexes on TEXT/BLOB can fail key-length limits or bloat index pages.',
    });
  }

  // Dialect compatibility
  if (draft.type === 'GIN' && dialect !== 'postgres') {
    hints.push({
      severity: 'info',
      title: `GIN is PostgreSQL-specific`,
      detail: `${dialect.toUpperCase()} DDL compiler will omit USING GIN and emit a standard index.`,
    });
  }
  if (draft.type === 'HASH' && draft.unique) {
    hints.push({
      severity: 'warning',
      title: 'UNIQUE is not supported on HASH indexes',
      detail: 'Switch Index Type to BTREE to enforce uniqueness in PostgreSQL.',
    });
  }
  if (draft.whereClause.trim() && (dialect === 'mysql' || dialect === 'mariadb' || dialect === 'oracle')) {
    hints.push({
      severity: 'info',
      title: 'Partial WHERE clause ignored for this dialect',
      detail: `PostgreSQL, SQLite, and SQL Server support filtered/partial indexes; ${dialect.toUpperCase()} does not.`,
    });
  }

  return hints;
}

export function buildSchemaIndexFromDraft(
  tableName: string,
  draft: IndexDraft,
  id: string
): SchemaIndex {
  return {
    id,
    name: draft.name.trim() || buildAutoIndexName(tableName, draft.columns, draft.unique),
    columns: [...draft.columns],
    columnDirections: draft.columns.map((_, i) => draft.columnDirections[i] || 'ASC'),
    unique: draft.unique,
    type: draft.type,
    whereClause: draft.whereClause.trim() || undefined,
  };
}
