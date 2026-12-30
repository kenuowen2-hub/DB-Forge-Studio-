import {
  ABSTRACT_DATA_TYPES,
  createId,
  type AbstractDataType,
  type CanonicalSchema,
  type Cardinality,
  type ForeignKey,
  type ReferentialAction,
  type RowRecord,
  type SchemaColumn,
  type SchemaTable,
  type SqlEditorTab,
} from '../types/schema';
import type {
  AiColumnSpec,
  AiGeneratedSchemaPayload,
  AiPatchOperation,
  AiSeedTableRows,
  AiTableSpec,
} from '../types/ai';

const TABLE_COLORS = ['#3B82F6', '#10B981', '#38BDF8', '#F59E0B', '#A78BFA', '#EC4899'];
const VALID_TYPES = new Set<string>(ABSTRACT_DATA_TYPES);
const VALID_REF_ACTIONS = new Set<string>(['CASCADE', 'SET NULL', 'RESTRICT', 'NO ACTION']);
const VALID_CARDINALITIES = new Set<string>(['1:1', '1:N', 'N:M']);

export function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // Fall back to JSON clone for non-cloneable wrappers
    }
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

export function normalizeRowsJson(raw: unknown): RowRecord[] {
  let decoded: unknown = raw;
  if (typeof raw === 'string') {
    try {
      decoded = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(decoded)) return [];
  return decoded.filter(
    (item): item is RowRecord =>
      Boolean(item) && typeof item === 'object' && !Array.isArray(item)
  );
}

export function sanitizeIdentifier(raw: string, fallback = 'item'): string {
  const cleaned = (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `t_${cleaned}` : cleaned;
}

export function normalizeAbstractType(raw: string | undefined): AbstractDataType {
  const upper = (raw || '').trim().toUpperCase();
  if (VALID_TYPES.has(upper)) return upper as AbstractDataType;
  if (upper.includes('BIGINT') || upper.includes('BIGSERIAL')) return 'BIGINT';
  if (upper.includes('INT') || upper.includes('SERIAL')) return 'INT';
  if (upper.includes('DEC') || upper.includes('NUM') || upper.includes('FLOAT') || upper.includes('DOUBLE') || upper.includes('MONEY')) {
    return 'DECIMAL';
  }
  if (upper.includes('BOOL') || upper === 'BIT') return 'BOOLEAN';
  if (upper.includes('UUID') || upper.includes('GUID')) return 'UUID';
  if (upper.includes('JSON')) return 'JSON';
  if (upper.includes('TIMESTAMP')) return 'TIMESTAMP';
  if (upper.includes('DATETIME')) return 'DATETIME';
  if (upper.includes('DATE')) return 'DATE';
  if (upper.includes('TEXT') || upper.includes('CLOB')) return 'TEXT';
  if (upper.includes('BLOB') || upper.includes('BINARY') || upper.includes('BYTEA')) return 'BLOB';
  return 'VARCHAR';
}

export function parseTypedScalar(raw: string, colType?: AbstractDataType): string | number | boolean | null {
  if (raw === '' || raw.toUpperCase() === 'NULL') return null;
  if (colType === 'BOOLEAN') {
    const low = raw.trim().toLowerCase();
    if (low === 'true' || low === '1' || low === 'yes') return true;
    if (low === 'false' || low === '0' || low === 'no') return false;
  }
  if (colType === 'INT' || colType === 'BIGINT' || colType === 'DECIMAL') {
    const num = Number(raw);
    if (Number.isFinite(num)) return num;
  }
  return raw;
}

export function normalizeAiColumn(spec: AiColumnSpec): SchemaColumn {
  const type = normalizeAbstractType(spec.type);
  const length =
    spec.length && spec.length.trim()
      ? spec.length.trim()
      : type === 'VARCHAR'
        ? '120'
        : type === 'DECIMAL'
          ? '12,2'
          : undefined;

  return {
    id: createId('col'),
    name: sanitizeIdentifier(spec.name, 'column'),
    type,
    length,
    primaryKey: Boolean(spec.primaryKey),
    autoIncrement: Boolean(spec.autoIncrement),
    notNull: Boolean(spec.notNull || spec.primaryKey),
    unique: Boolean(spec.unique || spec.primaryKey),
    defaultValue: spec.defaultValue?.trim() || undefined,
    checkConstraint: spec.checkConstraint?.trim() || undefined,
    comment: spec.comment?.trim() || undefined,
  };
}

export function buildSchemaTableFromSpec(
  spec: AiTableSpec,
  index: number,
  existingTables: SchemaTable[]
): SchemaTable {
  const cols = (spec.columns || []).map(normalizeAiColumn);
  if (cols.length === 0) {
    cols.push({
      id: createId('col'),
      name: 'id',
      type: 'BIGINT',
      primaryKey: true,
      autoIncrement: true,
      notNull: true,
      unique: true,
    });
  }

  const baseY = existingTables.length > 0
    ? existingTables.reduce((max, t) => Math.max(max, t.y), 0) + 330
    : 60;
  const colSlot = index % 3;
  const rowSlot = Math.floor(index / 3);
  const name = sanitizeIdentifier(spec.name, `table_${index + 1}`);
  const colNameSet = new Set(cols.map((c) => c.name));

  return {
    id: createId('tbl'),
    name,
    comment: spec.comment?.trim() || undefined,
    x: 60 + colSlot * 340,
    y: (existingTables.length > 0 ? baseY : 60) + rowSlot * 310,
    color: TABLE_COLORS[(existingTables.length + index) % TABLE_COLORS.length],
    columns: cols,
    indexes: (spec.indexes || [])
      .map((idx) => ({
        id: createId('idx'),
        name: sanitizeIdentifier(idx.name || `idx_${name}_${idx.columns.join('_')}`),
        columns: idx.columns.map((c) => sanitizeIdentifier(c)).filter((c) => colNameSet.has(c)),
        unique: Boolean(idx.unique),
        type: 'BTREE' as const,
      }))
      .filter((idx) => idx.columns.length > 0),
    uniqueConstraints: [],
    checks: [],
  };
}

function buildRowsForTables(
  tables: SchemaTable[],
  seedList: AiSeedTableRows[]
): Record<string, RowRecord[]> {
  const result: Record<string, RowRecord[]> = {};
  const byName = new Map(tables.map((t) => [t.name.toLowerCase(), t]));

  for (const seed of seedList || []) {
    const tbl = byName.get(sanitizeIdentifier(seed.tableName).toLowerCase());
    if (!tbl) continue;
    const colMap = new Map(tbl.columns.map((c) => [c.name, c.type]));
    const rows: RowRecord[] = (seed.rows || []).map((r) => {
      const rec: RowRecord = {};
      for (const col of tbl.columns) {
        rec[col.name] = null;
      }
      for (const kv of r.values || []) {
        const key = sanitizeIdentifier(kv.column);
        if (colMap.has(key)) {
          rec[key] = parseTypedScalar(String(kv.value ?? ''), colMap.get(key));
        }
      }
      return rec;
    });
    if (rows.length > 0) {
      result[tbl.name] = rows;
    }
  }
  return result;
}

export function isDestructivePatch(op: AiPatchOperation): boolean {
  if (op.destructive) return true;
  if (op.op === 'dropTable' || op.op === 'dropColumn' || op.op === 'deleteRows') {
    return true;
  }
  return false;
}

export function mergeGeneratedSchema(
  currentSchema: CanonicalSchema,
  currentRows: Record<string, RowRecord[]>,
  generated: AiGeneratedSchemaPayload,
  mode: 'replace' | 'merge'
): {
  nextSchema: CanonicalSchema;
  nextSampleRows: Record<string, RowRecord[]>;
  newSqlTabs: SqlEditorTab[];
  addedTables: number;
  addedForeignKeys: number;
  addedViews: number;
} {
  const existingTables = mode === 'replace' ? [] : [...currentSchema.tables];
  const existingTableNames = new Set(existingTables.map((t) => t.name.toLowerCase()));

  const addedTableObjects: SchemaTable[] = [];
  for (const spec of generated.tables || []) {
    const baseName = sanitizeIdentifier(spec.name, 'table');
    if (mode === 'merge' && existingTableNames.has(baseName.toLowerCase())) {
      continue;
    }
    const tbl = buildSchemaTableFromSpec(spec, addedTableObjects.length, existingTables);
    existingTableNames.add(tbl.name.toLowerCase());
    addedTableObjects.push(tbl);
  }

  const combinedTables = [...existingTables, ...addedTableObjects];
  const tableByName = new Map(combinedTables.map((t) => [t.name.toLowerCase(), t]));

  const nextFks: ForeignKey[] = mode === 'replace' ? [] : [...currentSchema.foreignKeys];
  let addedForeignKeys = 0;

  for (const fkSpec of generated.foreignKeys || []) {
    const src = tableByName.get(sanitizeIdentifier(fkSpec.sourceTable).toLowerCase());
    const tgt = tableByName.get(sanitizeIdentifier(fkSpec.targetTable).toLowerCase());
    if (!src || !tgt) continue;
    const srcColNorm = sanitizeIdentifier(fkSpec.sourceColumn);
    const tgtColNorm = sanitizeIdentifier(fkSpec.targetColumn);
    const srcColObj = src.columns.find((c) => c.name.toLowerCase() === srcColNorm.toLowerCase());
    const tgtColObj = tgt.columns.find((c) => c.name.toLowerCase() === tgtColNorm.toLowerCase());
    if (!srcColObj || !tgtColObj) continue;

    const dup = nextFks.some(
      (f) =>
        f.sourceTableId === src.id &&
        f.sourceColumn.toLowerCase() === srcColObj.name.toLowerCase() &&
        f.targetTableId === tgt.id &&
        f.targetColumn.toLowerCase() === tgtColObj.name.toLowerCase()
    );
    if (dup) continue;

    nextFks.push({
      id: createId('fk'),
      name: sanitizeIdentifier(fkSpec.name || `fk_${src.name}_${srcColObj.name}`),
      sourceTableId: src.id,
      sourceColumn: srcColObj.name,
      targetTableId: tgt.id,
      targetColumn: tgtColObj.name,
      cardinality: VALID_CARDINALITIES.has(fkSpec.cardinality || '')
        ? (fkSpec.cardinality as Cardinality)
        : '1:N',
      onDelete: VALID_REF_ACTIONS.has(fkSpec.onDelete || '')
        ? (fkSpec.onDelete as ReferentialAction)
        : 'RESTRICT',
      onUpdate: VALID_REF_ACTIONS.has(fkSpec.onUpdate || '')
        ? (fkSpec.onUpdate as ReferentialAction)
        : 'CASCADE',
    });
    addedForeignKeys++;
  }

  const nextViews = mode === 'replace' ? [] : [...currentSchema.views];
  const existingViewNames = new Set(nextViews.map((v) => v.name.toLowerCase()));
  let addedViews = 0;
  for (const v of generated.views || []) {
    const name = sanitizeIdentifier(v.name, 'view');
    if (existingViewNames.has(name.toLowerCase()) || !v.query?.trim()) continue;
    existingViewNames.add(name.toLowerCase());
    nextViews.push({
      id: createId('view'),
      name,
      query: v.query.trim(),
      comment: v.comment?.trim() || undefined,
    });
    addedViews++;
  }

  const generatedRows = buildRowsForTables(addedTableObjects, generated.sampleRows || []);
  const nextSampleRows: Record<string, RowRecord[]> =
    mode === 'replace' ? generatedRows : { ...currentRows, ...generatedRows };

  const newSqlTabs: SqlEditorTab[] = (generated.starterQueries || [])
    .filter((q) => q.sql?.trim())
    .map((q, idx) => ({
      id: createId('sqltab'),
      title: (q.title || `AI Query ${idx + 1}`).slice(0, 28),
      sql: q.sql.trim(),
    }));

  return {
    nextSchema: {
      tables: combinedTables,
      foreignKeys: nextFks,
      enums: mode === 'replace' ? [] : [...currentSchema.enums],
      views: nextViews,
    },
    nextSampleRows,
    newSqlTabs,
    addedTables: addedTableObjects.length,
    addedForeignKeys,
    addedViews,
  };
}

export interface PatchApplyResult {
  nextSchema: CanonicalSchema;
  nextSampleRows: Record<string, RowRecord[]>;
  nextSqlTabs: SqlEditorTab[];
  applied: string[];
  skipped: string[];
  warnings: string[];
  destructiveBlocked: AiPatchOperation[];
}

export function applyAiPatches(
  currentSchema: CanonicalSchema,
  currentRows: Record<string, RowRecord[]>,
  currentSqlTabs: SqlEditorTab[],
  operations: AiPatchOperation[],
  options: { allowDestructive?: boolean } = {}
): PatchApplyResult {
  const nextSchema: CanonicalSchema = deepClone(currentSchema);
  const nextSampleRows: Record<string, RowRecord[]> = deepClone(currentRows);
  const nextSqlTabs: SqlEditorTab[] = [...currentSqlTabs];
  const applied: string[] = [];
  const skipped: string[] = [];
  const warnings: string[] = [];
  const destructiveBlocked: AiPatchOperation[] = [];

  for (const op of operations) {
    if (isDestructivePatch(op) && !options.allowDestructive) {
      destructiveBlocked.push(op);
      continue;
    }

    switch (op.op) {
      case 'addTable': {
        if (!op.table) {
          skipped.push(`Skipped addTable: missing table spec.`);
          break;
        }
        const name = sanitizeIdentifier(op.table.name);
        if (nextSchema.tables.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
          skipped.push(`Table "${name}" already exists.`);
          break;
        }
        const tbl = buildSchemaTableFromSpec(op.table, 0, nextSchema.tables);
        nextSchema.tables.push(tbl);
        applied.push(`Added table "${tbl.name}"`);
        break;
      }

      case 'addColumn': {
        const tblName = sanitizeIdentifier(op.tableName || '');
        const tbl = nextSchema.tables.find((t) => t.name.toLowerCase() === tblName.toLowerCase());
        if (!tbl || !op.column) {
          skipped.push(`Skipped addColumn: target table "${op.tableName || '?'}" not found.`);
          break;
        }
        const col = normalizeAiColumn(op.column);
        if (tbl.columns.some((c) => c.name.toLowerCase() === col.name.toLowerCase())) {
          skipped.push(`Column "${tbl.name}.${col.name}" already exists.`);
          break;
        }
        tbl.columns.push(col);
        if (nextSampleRows[tbl.name]) {
          nextSampleRows[tbl.name] = nextSampleRows[tbl.name].map((row) => ({
            ...row,
            [col.name]: col.defaultValue ? parseTypedScalar(col.defaultValue.replace(/^'|'$/g, ''), col.type) : null,
          }));
        }
        applied.push(`Added column "${tbl.name}.${col.name}" (${col.type})`);
        break;
      }

      case 'modifyColumn': {
        const tblName = sanitizeIdentifier(op.tableName || '');
        const targetColName = sanitizeIdentifier(op.columnName || op.column?.name || '');
        const tbl = nextSchema.tables.find((t) => t.name.toLowerCase() === tblName.toLowerCase());
        const existing = tbl?.columns.find((c) => c.name.toLowerCase() === targetColName.toLowerCase());
        if (!tbl || !existing || !op.column) {
          skipped.push(`Skipped modifyColumn: "${op.tableName}.${targetColName}" not found.`);
          break;
        }
        const norm = normalizeAiColumn(op.column);
        existing.name = norm.name;
        existing.type = norm.type;
        existing.length = norm.length;
        existing.primaryKey = norm.primaryKey;
        existing.autoIncrement = norm.autoIncrement;
        existing.notNull = norm.notNull;
        existing.unique = norm.unique;
        existing.defaultValue = norm.defaultValue;
        existing.checkConstraint = norm.checkConstraint;
        existing.comment = norm.comment ?? existing.comment;
        applied.push(`Updated column "${tbl.name}.${existing.name}"`);
        break;
      }

      case 'addForeignKey': {
        const fk = op.foreignKey;
        if (!fk) {
          skipped.push('Skipped addForeignKey: missing specification.');
          break;
        }
        const src = nextSchema.tables.find(
          (t) => t.name.toLowerCase() === sanitizeIdentifier(fk.sourceTable).toLowerCase()
        );
        const tgt = nextSchema.tables.find(
          (t) => t.name.toLowerCase() === sanitizeIdentifier(fk.targetTable).toLowerCase()
        );
        const srcColNorm = sanitizeIdentifier(fk.sourceColumn);
        const tgtColNorm = sanitizeIdentifier(fk.targetColumn);
        const srcColObj = src?.columns.find((c) => c.name.toLowerCase() === srcColNorm.toLowerCase());
        const tgtColObj = tgt?.columns.find((c) => c.name.toLowerCase() === tgtColNorm.toLowerCase());
        if (!src || !tgt || !srcColObj || !tgtColObj) {
          skipped.push(`Skipped foreign key "${fk.sourceTable}.${fk.sourceColumn}" → "${fk.targetTable}.${fk.targetColumn}".`);
          break;
        }
        const dup = nextSchema.foreignKeys.some(
          (f) =>
            f.sourceTableId === src.id &&
            f.sourceColumn.toLowerCase() === srcColObj.name.toLowerCase() &&
            f.targetTableId === tgt.id &&
            f.targetColumn.toLowerCase() === tgtColObj.name.toLowerCase()
        );
        if (dup) {
          skipped.push(`Foreign key "${src.name}.${srcColObj.name}" → "${tgt.name}.${tgtColObj.name}" already exists.`);
          break;
        }
        nextSchema.foreignKeys.push({
          id: createId('fk'),
          name: sanitizeIdentifier(fk.name || `fk_${src.name}_${srcColObj.name}`),
          sourceTableId: src.id,
          sourceColumn: srcColObj.name,
          targetTableId: tgt.id,
          targetColumn: tgtColObj.name,
          cardinality: VALID_CARDINALITIES.has(fk.cardinality || '')
            ? (fk.cardinality as Cardinality)
            : '1:N',
          onDelete: VALID_REF_ACTIONS.has(fk.onDelete || '')
            ? (fk.onDelete as ReferentialAction)
            : 'RESTRICT',
          onUpdate: VALID_REF_ACTIONS.has(fk.onUpdate || '')
            ? (fk.onUpdate as ReferentialAction)
            : 'CASCADE',
        });
        applied.push(`Added foreign key "${src.name}.${srcColObj.name}" → "${tgt.name}.${tgtColObj.name}"`);
        break;
      }

      case 'addIndex': {
        const tblName = sanitizeIdentifier(op.tableName || '');
        const tbl = nextSchema.tables.find((t) => t.name.toLowerCase() === tblName.toLowerCase());
        if (!tbl || !op.index || op.index.columns.length === 0) {
          skipped.push(`Skipped addIndex: invalid target table or columns.`);
          break;
        }
        const validCols = op.index.columns
          .map((c) => {
            const norm = sanitizeIdentifier(c).toLowerCase();
            return tbl.columns.find((col) => col.name.toLowerCase() === norm)?.name;
          })
          .filter((c): c is string => Boolean(c));
        if (validCols.length === 0) {
          skipped.push(`Skipped addIndex on "${tbl.name}": columns not found.`);
          break;
        }
        const idxName = sanitizeIdentifier(op.index.name || `idx_${tbl.name}_${validCols.join('_')}`);
        if (tbl.indexes.some((i) => i.name.toLowerCase() === idxName.toLowerCase())) {
          skipped.push(`Index "${idxName}" already exists.`);
          break;
        }
        tbl.indexes.push({
          id: createId('idx'),
          name: idxName,
          columns: validCols,
          unique: Boolean(op.index.unique),
          type: op.index.type ?? 'BTREE',
        });
        applied.push(`Added ${op.index.unique ? 'unique ' : ''}index "${idxName}" on "${tbl.name}"`);
        break;
      }

      case 'addView': {
        if (!op.view || !op.view.query?.trim()) {
          skipped.push('Skipped addView: missing view query.');
          break;
        }
        const vName = sanitizeIdentifier(op.view.name, 'ai_view');
        if (nextSchema.views.some((v) => v.name.toLowerCase() === vName.toLowerCase())) {
          skipped.push(`View "${vName}" already exists.`);
          break;
        }
        nextSchema.views.push({
          id: createId('view'),
          name: vName,
          query: op.view.query.trim(),
          comment: op.view.comment?.trim() || undefined,
        });
        applied.push(`Added SQL view "${vName}"`);
        break;
      }

      case 'addQuery': {
        if (!op.query || !op.query.sql?.trim()) {
          skipped.push('Skipped addQuery: missing SQL.');
          break;
        }
        nextSqlTabs.push({
          id: createId('sqltab'),
          title: (op.query.title || 'AI Query').slice(0, 28),
          sql: op.query.sql.trim(),
        });
        applied.push(`Added SQL tab "${op.query.title || 'AI Query'}"`);
        break;
      }

      case 'patchRows': {
        const tblName = sanitizeIdentifier(op.tableName || '');
        const tbl = nextSchema.tables.find((t) => t.name.toLowerCase() === tblName.toLowerCase());
        if (!tbl || !op.rowsToUpsert?.length) {
          skipped.push(`Skipped patchRows: invalid target table "${op.tableName || '?'}".`);
          break;
        }
        const rows = nextSampleRows[tbl.name] ? [...nextSampleRows[tbl.name]] : [];
        const colMap = new Map(tbl.columns.map((c) => [c.name, c.type]));
        for (const item of op.rowsToUpsert) {
          const updated: RowRecord =
            item.rowIndex >= 0 && item.rowIndex < rows.length
              ? { ...rows[item.rowIndex] }
              : Object.fromEntries(tbl.columns.map((c) => [c.name, null]));
          for (const kv of item.values) {
            const key = sanitizeIdentifier(kv.column);
            if (colMap.has(key)) {
              updated[key] = parseTypedScalar(String(kv.value ?? ''), colMap.get(key));
            }
          }
          if (item.rowIndex >= 0 && item.rowIndex < rows.length) {
            rows[item.rowIndex] = updated;
          } else {
            rows.push(updated);
          }
        }
        nextSampleRows[tbl.name] = rows;
        applied.push(`Updated ${op.rowsToUpsert.length} row(s) in "${tbl.name}"`);
        break;
      }

      case 'dropTable': {
        const tblName = sanitizeIdentifier(op.tableName || '');
        const tbl = nextSchema.tables.find((t) => t.name.toLowerCase() === tblName.toLowerCase());
        if (!tbl) {
          skipped.push(`Table "${tblName}" not found for drop.`);
          break;
        }
        nextSchema.tables = nextSchema.tables.filter((t) => t.id !== tbl.id);
        nextSchema.foreignKeys = nextSchema.foreignKeys.filter(
          (f) => f.sourceTableId !== tbl.id && f.targetTableId !== tbl.id
        );
        for (const key of Object.keys(nextSampleRows)) {
          if (key.toLowerCase() === tbl.name.toLowerCase()) {
            delete nextSampleRows[key];
          }
        }
        const escaped = tbl.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const refRegex = new RegExp(`\\b${escaped}\\b`, 'i');
        const affectedViews = nextSchema.views
          .filter((v) => refRegex.test(v.query))
          .map((v) => v.name);
        if (affectedViews.length > 0) {
          warnings.push(
            `Dropped table "${tbl.name}" is still referenced by view(s): ${affectedViews.join(', ')}.`
          );
        }
        const affectedTabs = nextSqlTabs
          .filter((tab) => refRegex.test(tab.sql))
          .map((tab) => tab.title);
        if (affectedTabs.length > 0) {
          warnings.push(
            `Dropped table "${tbl.name}" is still referenced in SQL tab(s): ${affectedTabs.join(', ')}.`
          );
        }
        applied.push(`Dropped table "${tbl.name}"`);
        break;
      }

      case 'dropColumn': {
        const tblName = sanitizeIdentifier(op.tableName || '');
        const colNameNorm = sanitizeIdentifier(op.columnName || '').toLowerCase();
        const tbl = nextSchema.tables.find((t) => t.name.toLowerCase() === tblName.toLowerCase());
        const targetCol = tbl?.columns.find((c) => c.name.toLowerCase() === colNameNorm);
        if (!tbl || !targetCol) {
          skipped.push(`Column "${tblName}.${op.columnName || ''}" not found for drop.`);
          break;
        }
        const colLower = targetCol.name.toLowerCase();
        tbl.columns = tbl.columns.filter((c) => c.name.toLowerCase() !== colLower);
        tbl.indexes = tbl.indexes
          .map((idx) => ({
            ...idx,
            columns: idx.columns.filter((c) => c.toLowerCase() !== colLower),
          }))
          .filter((idx) => idx.columns.length > 0);
        const rowKey = Object.keys(nextSampleRows).find(
          (k) => k.toLowerCase() === tbl.name.toLowerCase()
        );
        if (rowKey && nextSampleRows[rowKey]) {
          nextSampleRows[rowKey] = nextSampleRows[rowKey].map((r) => {
            const copy = { ...r };
            for (const key of Object.keys(copy)) {
              if (key.toLowerCase() === colLower) {
                delete copy[key];
              }
            }
            return copy;
          });
        }
        applied.push(`Dropped column "${tbl.name}.${targetCol.name}"`);
        break;
      }

      case 'deleteRows': {
        const tblName = sanitizeIdentifier(op.tableName || '').toLowerCase();
        const matchedKey = Object.keys(nextSampleRows).find(
          (k) => k.toLowerCase() === tblName
        );
        const rows = matchedKey ? nextSampleRows[matchedKey] : undefined;
        if (!matchedKey || !rows || !op.rowIndicesToDelete?.length) {
          skipped.push(`No matching rows found in "${op.tableName || tblName}".`);
          break;
        }
        const toDrop = new Set(
          op.rowIndicesToDelete.filter((i) => Number.isInteger(i) && i >= 0 && i < rows.length)
        );
        if (toDrop.size === 0) {
          skipped.push(`No valid row indices to delete in "${matchedKey}".`);
          break;
        }
        nextSampleRows[matchedKey] = rows.filter((_, i) => !toDrop.has(i));
        applied.push(`Deleted ${toDrop.size} row(s) from "${matchedKey}"`);
        break;
      }
    }
  }

  return {
    nextSchema,
    nextSampleRows,
    nextSqlTabs,
    applied,
    skipped,
    warnings,
    destructiveBlocked,
  };
}
