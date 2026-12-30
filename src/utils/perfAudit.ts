import { quoteIdent } from '../compilers/sqlCompiler';
import type {
  CanonicalSchema,
  RowRecord,
  SchemaColumn,
  SchemaTable,
  SqlDialect,
} from '../types/schema';
import type { AiPatchOperation } from '../types/ai';
import { buildAutoIndexName } from './compositeIndex';

export type PerfFindingCategory =
  | 'missing-pk'
  | 'unindexed-fk'
  | 'missing-index'
  | 'redundant-index';

export type PerfSeverity = 'critical' | 'high' | 'medium' | 'low';

export interface PerfFinding {
  id: string;
  severity: PerfSeverity;
  category: PerfFindingCategory;
  tableId: string;
  tableName: string;
  columns: string[];
  title: string;
  explanation: string;
  impact: string;
  recommendation: string;
  sqlFix: string;
  patches: AiPatchOperation[];
  destructive?: boolean;
}

export interface PerfAuditStats {
  tablesScanned: number;
  foreignKeysScanned: number;
  indexesScanned: number;
  missingPrimaryKeys: number;
  unindexedForeignKeys: number;
  missingIndexes: number;
  redundantIndexes: number;
}

export interface PerfAuditReport {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  summary: string;
  dialect: SqlDialect;
  scannedAt: string;
  stats: PerfAuditStats;
  findings: PerfFinding[];
}

const SEVERITY_ORDER: Record<PerfSeverity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const LOOKUP_COL_PATTERN =
  /^(email|username|user_name|slug|code|sku|status|state|type|kind|category|role|currency|country|tenant_id|org_id|organization_id|external_id|reference_id|account_number|invoice_number)$/i;

const TEMPORAL_COL_PATTERN =
  /(created_at|updated_at|posted_at|occurred_at|deleted_at|expires_at|due_date|scheduled_at|timestamp)$/i;

function isCoveredByLeadingIndex(table: SchemaTable, columnName: string): boolean {
  const target = columnName.toLowerCase();
  const col = table.columns.find((c) => c.name.toLowerCase() === target);
  if (col && (col.primaryKey || col.unique)) {
    // Check single-column PK (composite PK only covers leftmost column, which we approximate as covered if unique or single PK)
    if (col.unique) return true;
    const pkCols = table.columns.filter((c) => c.primaryKey);
    if (pkCols.length === 1 && pkCols[0].name.toLowerCase() === target) return true;
    if (pkCols.length > 1 && pkCols[0].name.toLowerCase() === target) return true;
  }
  if (
    table.uniqueConstraints.some(
      (uq) => uq.columns.length > 0 && uq.columns[0].toLowerCase() === target
    )
  ) {
    return true;
  }
  return table.indexes.some(
    (idx) =>
      !idx.whereClause?.trim() &&
      idx.columns.length > 0 &&
      idx.columns[0].toLowerCase() === target
  );
}

function computeIndexSql(
  tableName: string,
  indexName: string,
  columns: string[],
  dialect: SqlDialect,
  opts?: { unique?: boolean; type?: 'BTREE' | 'HASH' | 'GIN' }
): string {
  const q = (id: string) => quoteIdent(id, dialect);
  const uniq = opts?.unique ? 'UNIQUE ' : '';
  const using =
    dialect === 'postgres' && opts?.type && opts.type !== 'BTREE'
      ? ` USING ${opts.type}`
      : '';
  return `CREATE ${uniq}INDEX ${q(indexName)} ON ${q(tableName)}${using} (${columns.map(q).join(', ')});`;
}

function gradeFromScore(score: number): PerfAuditReport['grade'] {
  if (score >= 90) return 'A';
  if (score >= 75) return 'B';
  if (score >= 60) return 'C';
  if (score >= 40) return 'D';
  return 'F';
}

function pickBestPkCandidate(table: SchemaTable): SchemaColumn | undefined {
  return (
    table.columns.find((c) => c.name.toLowerCase() === 'id') ??
    table.columns.find((c) => c.name.toLowerCase() === `${table.name.toLowerCase()}_id`) ??
    table.columns.find((c) => c.unique && (c.type === 'INT' || c.type === 'BIGINT' || c.type === 'UUID'))
  );
}

/**
 * Deterministically scans a CanonicalSchema for missing primary keys,
 * unindexed foreign keys, missing lookup/temporal/GIN indexes, and redundant indexes.
 * Produces actionable SQL DDL previews and safe AiPatchOperation fixes.
 */
export function runDatabasePerformanceAudit(params: {
  schema: CanonicalSchema;
  dialect: SqlDialect;
  sampleRows?: Record<string, RowRecord[]>;
}): PerfAuditReport {
  const { schema, dialect, sampleRows = {} } = params;
  const q = (id: string) => quoteIdent(id, dialect);
  const findings: PerfFinding[] = [];
  const tableById = new Map(schema.tables.map((t) => [t.id, t]));
  const plannedIndexKeys = new Set<string>();

  const registerPlanned = (tableId: string, cols: string[]) => {
    const key = `${tableId}::${cols.map((c) => c.toLowerCase()).join(',')}`;
    if (plannedIndexKeys.has(key)) return false;
    plannedIndexKeys.add(key);
    return true;
  };

  let missingPrimaryKeys = 0;
  let unindexedForeignKeys = 0;
  let missingIndexes = 0;
  let redundantIndexes = 0;
  let indexesScanned = 0;

  // 1. Missing Primary Keys
  for (const table of schema.tables) {
    indexesScanned += table.indexes.length;
    const hasPk = table.columns.some((c) => c.primaryKey);
    if (!hasPk) {
      missingPrimaryKeys++;
      const candidate = pickBestPkCandidate(table);
      if (candidate) {
        const sqlFix =
          dialect === 'sqlite'
            ? `-- SQLite requires recreating ${q(table.name)} to add PRIMARY KEY (${q(candidate.name)})`
            : `ALTER TABLE ${q(table.name)} ADD CONSTRAINT ${q(`pk_${table.name}`)} PRIMARY KEY (${q(candidate.name)});`;
        findings.push({
          id: `perf_pk_${table.id}`,
          severity: 'critical',
          category: 'missing-pk',
          tableId: table.id,
          tableName: table.name,
          columns: [candidate.name],
          title: `Table "${table.name}" is missing a primary key`,
          explanation: `No primary key is defined on "${table.name}". Existing column "${candidate.name}" (${candidate.type}) is a strong candidate.`,
          impact:
            'Breaks clustered indexing, replication, ORM updates, and allows duplicate rows causing full table scans.',
          recommendation: `Promote "${candidate.name}" to PRIMARY KEY (NOT NULL, UNIQUE).`,
          sqlFix,
          patches: [
            {
              op: 'modifyColumn',
              description: `Promote ${table.name}.${candidate.name} to PRIMARY KEY`,
              tableName: table.name,
              columnName: candidate.name,
              column: {
                name: candidate.name,
                type: candidate.type,
                length: candidate.length,
                primaryKey: true,
                autoIncrement: candidate.autoIncrement,
                notNull: true,
                unique: true,
                defaultValue: candidate.defaultValue,
                checkConstraint: candidate.checkConstraint,
                comment: candidate.comment,
              },
            },
          ],
        });
      } else {
        const pkType = dialect === 'postgres' ? 'BIGINT GENERATED BY DEFAULT AS IDENTITY' : 'BIGINT';
        const sqlFix = `ALTER TABLE ${q(table.name)} ADD COLUMN ${q('id')} ${pkType} PRIMARY KEY;`;
        findings.push({
          id: `perf_pk_${table.id}`,
          severity: 'critical',
          category: 'missing-pk',
          tableId: table.id,
          tableName: table.name,
          columns: ['id'],
          title: `Table "${table.name}" is missing a primary key`,
          explanation: `"${table.name}" has no primary key column and no obvious unique identifier candidate.`,
          impact:
            'Row-level lookups, replication slots, and foreign-key references cannot uniquely address rows.',
          recommendation: 'Add a surrogate auto-increment BIGINT "id" primary key column.',
          sqlFix,
          patches: [
            {
              op: 'addColumn',
              description: `Add surrogate BIGINT PRIMARY KEY "id" to ${table.name}`,
              tableName: table.name,
              column: {
                name: 'id',
                type: 'BIGINT',
                primaryKey: true,
                autoIncrement: true,
                notNull: true,
                unique: true,
              },
            },
          ],
        });
      }
    }
  }

  // 2. Unindexed Foreign Keys
  const fkColsByTable = new Map<string, Set<string>>();
  for (const fk of schema.foreignKeys) {
    const src = tableById.get(fk.sourceTableId);
    const tgt = tableById.get(fk.targetTableId);
    if (!src || !tgt) continue;

    if (!fkColsByTable.has(src.id)) fkColsByTable.set(src.id, new Set());
    fkColsByTable.get(src.id)!.add(fk.sourceColumn.toLowerCase());

    if (!isCoveredByLeadingIndex(src, fk.sourceColumn)) {
      unindexedForeignKeys++;
      const idxName = buildAutoIndexName(src.name, [fk.sourceColumn], false);
      registerPlanned(src.id, [fk.sourceColumn]);
      const coveredInMiddle = src.indexes.some(
        (i) =>
          i.columns.length > 1 &&
          i.columns.slice(1).some((c) => c.toLowerCase() === fk.sourceColumn.toLowerCase())
      );

      findings.push({
        id: `perf_fk_${fk.id}`,
        severity: 'high',
        category: 'unindexed-fk',
        tableId: src.id,
        tableName: src.name,
        columns: [fk.sourceColumn],
        title: `Unindexed foreign key "${src.name}.${fk.sourceColumn}"`,
        explanation: coveredInMiddle
          ? `Column "${fk.sourceColumn}" references "${tgt.name}.${fk.targetColumn}", and only appears as a non-leading column in an existing composite index.`
          : `Foreign key "${fk.name}" referencing "${tgt.name}.${fk.targetColumn}" has no supporting index on "${src.name}.${fk.sourceColumn}".`,
        impact:
          'Causes sequential table scans on JOINs and triggers full-table locks during parent DELETE/UPDATE cascades.',
        recommendation: `Create a B-Tree index with "${fk.sourceColumn}" as the leading column.`,
        sqlFix: computeIndexSql(src.name, idxName, [fk.sourceColumn], dialect),
        patches: [
          {
            op: 'addIndex',
            description: `Add index "${idxName}" on ${src.name}(${fk.sourceColumn})`,
            tableName: src.name,
            index: {
              name: idxName,
              columns: [fk.sourceColumn],
              unique: false,
            },
          },
        ],
      });
    }
  }

  // 3. Missing lookup, temporal, and JSON/GIN indexes
  for (const table of schema.tables) {
    const fkSet = fkColsByTable.get(table.id) ?? new Set<string>();
    const rowCount = sampleRows[table.name]?.length ?? 0;

    for (const col of table.columns) {
      const colLower = col.name.toLowerCase();
      if (col.primaryKey || col.unique || fkSet.has(colLower)) continue;
      if (isCoveredByLeadingIndex(table, col.name)) continue;

      // JSON columns on PostgreSQL benefit from GIN
      if (col.type === 'JSON' && dialect === 'postgres') {
        if (!registerPlanned(table.id, [col.name])) continue;
        missingIndexes++;
        const idxName = buildAutoIndexName(table.name, [col.name], false);
        findings.push({
          id: `perf_gin_${table.id}_${col.name}`,
          severity: 'low',
          category: 'missing-index',
          tableId: table.id,
          tableName: table.name,
          columns: [col.name],
          title: `Unindexed JSON column "${table.name}.${col.name}"`,
          explanation: `JSON/JSONB column "${col.name}" lacks a GIN index for containment or key-existence queries.`,
          impact: 'JSON path filters (@>, ?) scan every row in the table without a GIN index.',
          recommendation: `Add a PostgreSQL GIN index on "${col.name}".`,
          sqlFix: computeIndexSql(table.name, idxName, [col.name], dialect, { type: 'GIN' }),
          patches: [
            {
              op: 'addIndex',
              description: `Add index "${idxName}" on ${table.name}(${col.name})`,
              tableName: table.name,
              index: {
                name: idxName,
                columns: [col.name],
                unique: false,
                type: 'GIN',
              },
            },
          ],
        });
        continue;
      }

      // Skip LOBs from standard B-Tree suggestions
      if (col.type === 'BLOB' || col.type === 'TEXT') continue;

      const isLookup = LOOKUP_COL_PATTERN.test(col.name) || Boolean(col.enumName);
      const isTemporal =
        TEMPORAL_COL_PATTERN.test(col.name) ||
        col.type === 'TIMESTAMP' ||
        col.type === 'DATETIME';

      if (isLookup) {
        if (!registerPlanned(table.id, [col.name])) continue;
        missingIndexes++;
        const idxName = buildAutoIndexName(table.name, [col.name], false);
        const isHighValue = /^(email|slug|code|tenant_id|org_id|status|state)$/i.test(col.name);
        findings.push({
          id: `perf_idx_${table.id}_${col.name}`,
          severity: isHighValue || rowCount >= 50 ? 'medium' : 'low',
          category: 'missing-index',
          tableId: table.id,
          tableName: table.name,
          columns: [col.name],
          title: `Missing lookup index on "${table.name}.${col.name}"`,
          explanation: `Frequently filtered column "${col.name}" (${col.type}${col.enumName ? ` · enum ${col.enumName}` : ''}) has no leading index.`,
          impact:
            rowCount >= 25
              ? `WHERE/ORDER BY queries on "${col.name}" will perform full scans across ${rowCount}+ rows.`
              : `Queries filtering by "${col.name}" will degrade to full table scans as data grows.`,
          recommendation: `Add a B-Tree index on "${col.name}".`,
          sqlFix: computeIndexSql(table.name, idxName, [col.name], dialect),
          patches: [
            {
              op: 'addIndex',
              description: `Add lookup index "${idxName}" on ${table.name}(${col.name})`,
              tableName: table.name,
              index: {
                name: idxName,
                columns: [col.name],
                unique: false,
              },
            },
          ],
        });
      } else if (isTemporal && (table.indexes.length === 0 || TEMPORAL_COL_PATTERN.test(col.name))) {
        if (!registerPlanned(table.id, [col.name])) continue;
        // Recommend composite with status or FK if present, otherwise single column
        const statusCol = table.columns.find(
          (c) => !c.primaryKey && (Boolean(c.enumName) || /^(status|state)$/i.test(c.name))
        );
        const firstFkName = schema.foreignKeys.find((fk) => fk.sourceTableId === table.id)?.sourceColumn;
        const leadCol = statusCol?.name ?? (firstFkName && firstFkName !== col.name ? firstFkName : undefined);
        const alreadyPairedComposite = table.indexes.some(
          (i) =>
            !i.whereClause?.trim() &&
            i.columns.length >= 2 &&
            i.columns[1].toLowerCase() === colLower
        );
        if (alreadyPairedComposite) continue;

        const targetCols = leadCol ? [leadCol, col.name] : [col.name];

        if (targetCols.length === 2 && !registerPlanned(table.id, targetCols)) continue;

        missingIndexes++;
        const idxName = buildAutoIndexName(table.name, targetCols, false);
        findings.push({
          id: `perf_time_${table.id}_${col.name}`,
          severity: 'low',
          category: 'missing-index',
          tableId: table.id,
          tableName: table.name,
          columns: targetCols,
          title:
            targetCols.length === 2
              ? `Add composite sort index on "${table.name}" (${targetCols.join(', ')})`
              : `Missing temporal index on "${table.name}.${col.name}"`,
          explanation:
            targetCols.length === 2
              ? `Pairing filter column "${targetCols[0]}" with timestamp "${col.name}" optimizes recent-first dashboard and timeline queries.`
              : `Timestamp column "${col.name}" is commonly used in range filters and ORDER BY clauses but is unindexed.`,
          impact: 'Prevents expensive filesorts and full scans on date-range or newest-first queries.',
          recommendation: `Create index "${idxName}" on (${targetCols.join(', ')}).`,
          sqlFix: computeIndexSql(table.name, idxName, targetCols, dialect),
          patches: [
            {
              op: 'addIndex',
              description: `Add index "${idxName}" on ${table.name}(${targetCols.join(', ')})`,
              tableName: table.name,
              index: {
                name: idxName,
                columns: targetCols,
                unique: false,
              },
            },
          ],
        });
      }
    }

    // 4. Redundant / Duplicate / Overly Wide Indexes
    const seenIndexSigs = new Map<string, string>();
    for (const idx of table.indexes) {
      const sig = idx.columns.map((c) => c.toLowerCase()).join(',');
      if (seenIndexSigs.has(sig)) {
        redundantIndexes++;
        const keepName = seenIndexSigs.get(sig)!;
        findings.push({
          id: `perf_dup_${table.id}_${idx.id}`,
          severity: 'low',
          category: 'redundant-index',
          tableId: table.id,
          tableName: table.name,
          columns: idx.columns,
          title: `Duplicate index "${idx.name}" on "${table.name}"`,
          explanation: `Index "${idx.name}" covers the exact same columns (${idx.columns.join(', ')}) as "${keepName}".`,
          impact: 'Doubles write overhead on INSERT/UPDATE/DELETE and wastes memory/disk without improving read speed.',
          recommendation: `Review and drop the redundant index "${idx.name}".`,
          sqlFix: `DROP INDEX ${q(idx.name)}${dialect === 'mysql' || dialect === 'mariadb' || dialect === 'mssql' ? ` ON ${q(table.name)}` : ''};`,
          patches: [],
          destructive: true,
        });
        continue;
      }
      seenIndexSigs.set(sig, idx.name);

      // Leftmost prefix covered by a wider index on same table
      const covering = table.indexes.find(
        (other) =>
          other.id !== idx.id &&
          !other.whereClause?.trim() &&
          !idx.whereClause?.trim() &&
          !idx.unique &&
          other.columns.length > idx.columns.length &&
          idx.columns.every((c, i) => other.columns[i]?.toLowerCase() === c.toLowerCase())
      );
      if (covering) {
        redundantIndexes++;
        findings.push({
          id: `perf_prefix_${table.id}_${idx.id}`,
          severity: 'low',
          category: 'redundant-index',
          tableId: table.id,
          tableName: table.name,
          columns: idx.columns,
          title: `Redundant prefix index "${idx.name}" on "${table.name}"`,
          explanation: `Index (${idx.columns.join(', ')}) is already covered by the leftmost prefix of "${covering.name}" (${covering.columns.join(', ')}).`,
          impact: 'Adds unnecessary write amplification and buffer-pool bloat with minimal read benefit.',
          recommendation: `Consider dropping "${idx.name}" and relying on "${covering.name}".`,
          sqlFix: `DROP INDEX ${q(idx.name)}${dialect === 'mysql' || dialect === 'mariadb' || dialect === 'mssql' ? ` ON ${q(table.name)}` : ''};`,
          patches: [],
          destructive: true,
        });
      }
    }
  }

  // Remove single-column missing-index recommendations superseded by a composite recommendation on the same leading column
  const compositeLeads = new Set<string>();
  for (const f of findings) {
    if (f.category === 'missing-index' && f.columns.length > 1) {
      compositeLeads.add(`${f.tableId}::${f.columns[0].toLowerCase()}`);
    }
  }
  const dedupedFindings = findings.filter((f) => {
    if (f.category === 'missing-index' && f.columns.length === 1) {
      if (compositeLeads.has(`${f.tableId}::${f.columns[0].toLowerCase()}`)) {
        missingIndexes--;
        return false;
      }
    }
    return true;
  });
  findings.length = 0;
  findings.push(...dedupedFindings);

  // Sort by severity then table name
  findings.sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      a.tableName.localeCompare(b.tableName) ||
      a.title.localeCompare(b.title)
  );

  // Weighted score calculation
  let penalty = 0;
  for (const f of findings) {
    if (f.category === 'missing-pk') penalty += 25;
    else if (f.category === 'unindexed-fk') penalty += 12;
    else if (f.category === 'missing-index') {
      penalty += f.severity === 'high' ? 8 : f.severity === 'medium' ? 5 : 2;
    } else if (f.category === 'redundant-index') penalty += 2;
  }
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const grade = gradeFromScore(score);

  const summary =
    findings.length === 0
      ? `Scanned ${schema.tables.length} table(s), ${schema.foreignKeys.length} FK(s), and ${indexesScanned} index(es) — no bottlenecks detected.`
      : `Found ${missingPrimaryKeys} missing PK(s), ${unindexedForeignKeys} unindexed FK(s), ${missingIndexes} missing index(es), and ${redundantIndexes} redundant index(es) across ${schema.tables.length} table(s).`;

  return {
    score,
    grade,
    summary,
    dialect,
    scannedAt: new Date().toISOString(),
    stats: {
      tablesScanned: schema.tables.length,
      foreignKeysScanned: schema.foreignKeys.length,
      indexesScanned,
      missingPrimaryKeys,
      unindexedForeignKeys,
      missingIndexes,
      redundantIndexes,
    },
    findings,
  };
}

export function formatPerfReportMarkdown(report: PerfAuditReport): string {
  const lines: string[] = [
    `# Database Performance Audit (${report.dialect.toUpperCase()})`,
    ``,
    `- **Score:** ${report.score}/100 (Grade ${report.grade})`,
    `- **Tables Scanned:** ${report.stats.tablesScanned}`,
    `- **Foreign Keys Scanned:** ${report.stats.foreignKeysScanned}`,
    `- **Indexes Scanned:** ${report.stats.indexesScanned}`,
    `- **Findings:** ${report.findings.length} (${report.stats.missingPrimaryKeys} missing PK, ${report.stats.unindexedForeignKeys} unindexed FK, ${report.stats.missingIndexes} missing index, ${report.stats.redundantIndexes} redundant)`,
    ``,
    report.summary,
    ``,
  ];

  if (report.findings.length > 0) {
    lines.push(`## Actionable Findings`, ``);
    for (const f of report.findings) {
      lines.push(`### [${f.severity.toUpperCase()}] ${f.title}`);
      lines.push(`- **Category:** ${f.category}`);
      lines.push(`- **Table:** \`${f.tableName}\` (${f.columns.join(', ')})`);
      lines.push(`- **Why:** ${f.explanation}`);
      lines.push(`- **Impact:** ${f.impact}`);
      lines.push(`- **Fix:**`);
      lines.push('```sql');
      lines.push(f.sqlFix);
      lines.push('```');
      lines.push(``);
    }
  }

  return lines.join('\n');
}
