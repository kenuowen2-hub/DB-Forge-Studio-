import {
  createId,
  type AbstractDataType,
  type ForeignKey,
  type ReferentialAction,
  type SchemaColumn,
  type SchemaTable,
} from '../types/schema';

export interface ParsedSqlResult {
  tables: SchemaTable[];
  foreignKeys: ForeignKey[];
  warnings: string[];
}

function unquote(ident: string): string {
  return ident.trim().replace(/^[`"\[]/, '').replace(/[`"\]]$/, '').trim();
}

function mapRawType(rawType: string): { type: AbstractDataType; length?: string } {
  const clean = rawType.trim().toUpperCase();
  const lenMatch = clean.match(/\(([^)]+)\)/);
  const length = lenMatch ? lenMatch[1].replace(/\s+/g, '') : undefined;
  const base = clean.replace(/\(.*\)/, '').trim();

  if (base.includes('BIGINT') || base === 'BIGSERIAL' || base === 'INT8') {
    return { type: 'BIGINT' };
  }
  if (
    base === 'INT' ||
    base === 'INTEGER' ||
    base === 'SERIAL' ||
    base === 'SMALLINT' ||
    base === 'TINYINT' ||
    base === 'MEDIUMINT' ||
    base === 'INT4'
  ) {
    if (base === 'TINYINT' && length === '1') return { type: 'BOOLEAN' };
    return { type: 'INT' };
  }
  if (
    base.includes('DECIMAL') ||
    base.includes('NUMERIC') ||
    base === 'FLOAT' ||
    base === 'DOUBLE' ||
    base === 'REAL' ||
    base === 'MONEY'
  ) {
    return { type: 'DECIMAL', length: length || '12,2' };
  }
  if (base === 'NUMBER') {
    if (length && !length.includes(',') && Number(length) >= 15) return { type: 'BIGINT' };
    if (length && !length.includes(',')) return { type: 'INT' };
    return { type: 'DECIMAL', length: length || '12,2' };
  }
  if (base === 'BOOLEAN' || base === 'BOOL' || base === 'BIT') {
    return { type: 'BOOLEAN' };
  }
  if (base === 'UUID' || base === 'UNIQUEIDENTIFIER') {
    return { type: 'UUID' };
  }
  if (base === 'JSON' || base === 'JSONB') {
    return { type: 'JSON' };
  }
  if (base.includes('BLOB') || base === 'BYTEA' || base === 'VARBINARY' || base === 'BINARY') {
    return { type: 'BLOB' };
  }
  if (base === 'DATE') {
    return { type: 'DATE' };
  }
  if (base.includes('DATETIME')) {
    return { type: 'DATETIME' };
  }
  if (base.includes('TIMESTAMP')) {
    return { type: 'TIMESTAMP' };
  }
  if (base.includes('TEXT') || base === 'CLOB' || base === 'NTEXT') {
    return { type: 'TEXT' };
  }
  if (base.includes('CHAR') || base.includes('VARCHAR2') || base.includes('NVARCHAR')) {
    if (length === 'MAX') return { type: 'TEXT' };
    return { type: 'VARCHAR', length: length || '255' };
  }
  return { type: 'VARCHAR', length: length || '255' };
}

function splitTopLevelCommas(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inSingle = false;
  let buf = '';

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'" && body[i - 1] !== '\\') {
      inSingle = !inSingle;
    } else if (!inSingle) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      else if (ch === ',' && depth === 0) {
        if (buf.trim()) parts.push(buf.trim());
        buf = '';
        continue;
      }
    }
    buf += ch;
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts;
}

function normalizeAction(raw?: string): ReferentialAction {
  const u = (raw || '').toUpperCase().trim();
  if (u === 'CASCADE') return 'CASCADE';
  if (u === 'SET NULL') return 'SET NULL';
  if (u === 'RESTRICT') return 'RESTRICT';
  return 'NO ACTION';
}

export function parseCreateTableSQL(sql: string): ParsedSqlResult {
  const tables: SchemaTable[] = [];
  const pendingFks: {
    name?: string;
    sourceTable: string;
    sourceColumn: string;
    targetTable: string;
    targetColumn: string;
    onDelete: ReferentialAction;
    onUpdate: ReferentialAction;
  }[] = [];
  const warnings: string[] = [];

  // Strip line comments and block comments
  const cleaned = sql
    .replace(/--[^\n]*/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');

  const createRegex =
    /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:(?:[`"\[]?\w+[`"\]]?\.)?([`"\[]?[\w]+[`"\]]?))\s*\(/gi;

  let match: RegExpExecArray | null;
  while ((match = createRegex.exec(cleaned)) !== null) {
    const tableName = unquote(match[1]);
    const openIdx = match.index + match[0].length - 1;
    let depth = 0;
    let inStr = false;
    let closeIdx = -1;

    for (let i = openIdx; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (ch === "'" && cleaned[i - 1] !== '\\') inStr = !inStr;
      else if (!inStr) {
        if (ch === '(') depth++;
        else if (ch === ')') {
          depth--;
          if (depth === 0) {
            closeIdx = i;
            break;
          }
        }
      }
    }

    if (closeIdx === -1) {
      warnings.push(`Could not find closing parenthesis for table "${tableName}".`);
      continue;
    }

    const body = cleaned.slice(openIdx + 1, closeIdx);
    const items = splitTopLevelCommas(body);
    const tableId = createId('tbl');
    const columns: SchemaColumn[] = [];
    const tablePkCols = new Set<string>();
    const indexes: SchemaTable['indexes'] = [];
    const uniqueConstraints: SchemaTable['uniqueConstraints'] = [];
    const checks: SchemaTable['checks'] = [];

    for (const rawItem of items) {
      const item = rawItem.replace(/\s+/g, ' ').trim();
      const upper = item.toUpperCase();

      // Table-level PRIMARY KEY
      const pkMatch = item.match(/^(?:CONSTRAINT\s+[`"\[]?([\w]+)[`"\]]?\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i);
      if (pkMatch) {
        pkMatch[2].split(',').forEach((c) => tablePkCols.add(unquote(c)));
        continue;
      }

      // Table-level FOREIGN KEY
      const fkMatch = item.match(
        /^(?:CONSTRAINT\s+([`"\[]?[\w]+[`"\]]?)\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+(?:[`"\[]?\w+[`"\]]?\.)?([`"\[]?[\w]+[`"\]]?)\s*\(([^)]+)\)(.*)$/i
      );
      if (fkMatch) {
        const rest = fkMatch[5] || '';
        const delM = rest.match(/ON\s+DELETE\s+(CASCADE|SET\s+NULL|RESTRICT|NO\s+ACTION)/i);
        const updM = rest.match(/ON\s+UPDATE\s+(CASCADE|SET\s+NULL|RESTRICT|NO\s+ACTION)/i);
        pendingFks.push({
          name: fkMatch[1] ? unquote(fkMatch[1]) : undefined,
          sourceTable: tableName,
          sourceColumn: unquote(fkMatch[2].split(',')[0]),
          targetTable: unquote(fkMatch[3]),
          targetColumn: unquote(fkMatch[4].split(',')[0]),
          onDelete: normalizeAction(delM?.[1]),
          onUpdate: normalizeAction(updM?.[1]),
        });
        continue;
      }

      // Table-level UNIQUE
      const uqMatch = item.match(
        /^(?:CONSTRAINT\s+([`"\[]?[\w]+[`"\]]?)\s+)?UNIQUE(?:\s+(?:KEY|INDEX))?(?:\s+([`"\[]?[\w]+[`"\]]?))?\s*\(([^)]+)\)/i
      );
      if (uqMatch) {
        const cols = uqMatch[3].split(',').map(unquote).filter(Boolean);
        uniqueConstraints.push({
          id: createId('uq'),
          name: unquote(uqMatch[1] || uqMatch[2] || `uq_${tableName}_${cols.join('_')}`),
          columns: cols,
        });
        continue;
      }

      // Table-level CHECK
      const chkMatch = item.match(
        /^(?:CONSTRAINT\s+([`"\[]?[\w]+[`"\]]?)\s+)?CHECK\s*\((.+)\)$/i
      );
      if (chkMatch) {
        checks.push({
          id: createId('chk'),
          name: unquote(chkMatch[1] || `chk_${tableName}_${checks.length + 1}`),
          expression: chkMatch[2].trim(),
        });
        continue;
      }

      // Skip standalone KEY / INDEX lines (MySQL)
      if (/^(?:KEY|INDEX)\s+/i.test(upper)) {
        const idxM = item.match(/^(?:KEY|INDEX)\s+([`"\[]?[\w]+[`"\]]?)\s*\(([^)]+)\)/i);
        if (idxM) {
          indexes.push({
            id: createId('idx'),
            name: unquote(idxM[1]),
            columns: idxM[2].split(',').map(unquote).filter(Boolean),
            unique: false,
            type: 'BTREE',
          });
        }
        continue;
      }

      // Column definition
      const colMatch = item.match(
        /^([`"\[]?[\w]+[`"\]]?)\s+([A-Za-z][A-Za-z0-9_]*(?:\s*\([^)]*\))?)(.*)$/
      );
      if (!colMatch) {
        warnings.push(`Skipped unrecognized clause in "${tableName}": ${item}`);
        continue;
      }

      const colName = unquote(colMatch[1]);
      const rawType = colMatch[2];
      const rest = colMatch[3] || '';
      const restUpper = rest.toUpperCase();
      const { type, length } = mapRawType(rawType);

      const isSerial = /\b(BIGSERIAL|SERIAL)\b/i.test(rawType);
      const autoIncrement =
        isSerial ||
        /\b(AUTO_INCREMENT|AUTOINCREMENT|IDENTITY(?:\s*\(\s*\d+\s*,\s*\d+\s*\))?|GENERATED\s+(?:BY\s+DEFAULT|ALWAYS)\s+AS\s+IDENTITY)\b/i.test(
          rest
        );
      const primaryKey = /\bPRIMARY\s+KEY\b/i.test(restUpper);
      const notNull = primaryKey || /\bNOT\s+NULL\b/i.test(restUpper);
      const unique = /\bUNIQUE\b/i.test(restUpper);

      let defaultValue: string | undefined;
      const defMatch = rest.match(/\bDEFAULT\s+('(?:''|[^'])*'|[^\s,]+)/i);
      if (defMatch) defaultValue = defMatch[1].trim();

      let comment: string | undefined;
      const cmtMatch = rest.match(/\bCOMMENT\s+'((?:''|[^'])*)'/i);
      if (cmtMatch) comment = cmtMatch[1].replace(/''/g, "'");

      let checkConstraint: string | undefined;
      const inlineChk = rest.match(/\bCHECK\s*\(([^)]+)\)/i);
      if (inlineChk) checkConstraint = inlineChk[1].trim();

      columns.push({
        id: createId('col'),
        name: colName,
        type,
        length,
        primaryKey,
        autoIncrement,
        notNull,
        unique: unique || primaryKey,
        defaultValue,
        checkConstraint,
        comment,
      });

      // Inline REFERENCES
      const inlineRef = rest.match(
        /\bREFERENCES\s+(?:[`"\[]?\w+[`"\]]?\.)?([`"\[]?[\w]+[`"\]]?)\s*\(([^)]+)\)/i
      );
      if (inlineRef) {
        pendingFks.push({
          sourceTable: tableName,
          sourceColumn: colName,
          targetTable: unquote(inlineRef[1]),
          targetColumn: unquote(inlineRef[2].split(',')[0]),
          onDelete: 'NO ACTION',
          onUpdate: 'NO ACTION',
        });
      }
    }

    for (const col of columns) {
      if (tablePkCols.has(col.name)) {
        col.primaryKey = true;
        col.notNull = true;
      }
    }

    const idx = tables.length;
    tables.push({
      id: tableId,
      name: tableName,
      x: 60 + (idx % 3) * 350,
      y: 60 + Math.floor(idx / 3) * 310,
      columns,
      indexes,
      uniqueConstraints,
      checks,
    });
  }

  // Parse standalone CREATE INDEX statements
  const idxRegex =
    /CREATE\s+(UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?([`"\[]?[\w]+[`"\]]?)\s+ON\s+(?:[`"\[]?\w+[`"\]]?\.)?([`"\[]?[\w]+[`"\]]?)\s*\(([^)]+)\)/gi;
  let im: RegExpExecArray | null;
  while ((im = idxRegex.exec(cleaned)) !== null) {
    const tbl = tables.find((t) => t.name.toLowerCase() === unquote(im![3]).toLowerCase());
    if (tbl) {
      tbl.indexes.push({
        id: createId('idx'),
        name: unquote(im[2]),
        columns: im[4].split(',').map(unquote).filter(Boolean),
        unique: Boolean(im[1]),
        type: 'BTREE',
      });
    }
  }

  // Resolve FKs
  const foreignKeys: ForeignKey[] = [];
  for (const pf of pendingFks) {
    const src = tables.find((t) => t.name.toLowerCase() === pf.sourceTable.toLowerCase());
    const tgt = tables.find((t) => t.name.toLowerCase() === pf.targetTable.toLowerCase());
    if (!src || !tgt) {
      warnings.push(
        `Skipped FK ${pf.sourceTable}.${pf.sourceColumn} -> ${pf.targetTable}.${pf.targetColumn} (table not found in script).`
      );
      continue;
    }
    foreignKeys.push({
      id: createId('fk'),
      name: pf.name || `fk_${src.name}_${pf.sourceColumn}`,
      sourceTableId: src.id,
      sourceColumn: pf.sourceColumn,
      targetTableId: tgt.id,
      targetColumn: pf.targetColumn,
      cardinality: '1:N',
      onDelete: pf.onDelete,
      onUpdate: pf.onUpdate,
    });
  }

  if (tables.length === 0 && warnings.length === 0) {
    warnings.push('No valid CREATE TABLE statements were found in the SQL script.');
  }

  return { tables, foreignKeys, warnings };
}
