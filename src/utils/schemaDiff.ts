import {
  compileTableDDL,
  mapDataType,
  quoteIdent,
} from '../compilers/sqlCompiler';
import type {
  CanonicalSchema,
  ForeignKey,
  SchemaColumn,
  SchemaTable,
  SqlDialect,
} from '../types/schema';

export interface ColumnDiff {
  status: 'added' | 'removed' | 'modified';
  columnName: string;
  changes: string[];
  before?: SchemaColumn;
  after?: SchemaColumn;
}

export interface TableDiff {
  status: 'added' | 'removed' | 'modified';
  tableName: string;
  before?: SchemaTable;
  after?: SchemaTable;
  columnDiffs: ColumnDiff[];
  fkAdded: ForeignKey[];
  fkRemoved: ForeignKey[];
}

export interface SchemaDiffResult {
  tableDiffs: TableDiff[];
  hasChanges: boolean;
  hasDestructiveChanges: boolean;
  destructiveReasons: string[];
  upSql: string;
  downSql: string;
  summary: {
    tablesAdded: number;
    tablesRemoved: number;
    tablesModified: number;
    columnsAdded: number;
    columnsRemoved: number;
    columnsModified: number;
  };
}

function compareColumns(a: SchemaColumn, b: SchemaColumn): string[] {
  const changes: string[] = [];
  if (a.type !== b.type || (a.length || '') !== (b.length || '')) {
    changes.push(
      `type: ${a.type}${a.length ? `(${a.length})` : ''} -> ${b.type}${b.length ? `(${b.length})` : ''}`
    );
  }
  if (a.notNull !== b.notNull) changes.push(`nullable: ${!a.notNull} -> ${!b.notNull}`);
  if (a.primaryKey !== b.primaryKey) changes.push(`PK: ${a.primaryKey} -> ${b.primaryKey}`);
  if (a.unique !== b.unique) changes.push(`UNIQUE: ${a.unique} -> ${b.unique}`);
  if (a.autoIncrement !== b.autoIncrement) {
    changes.push(`AUTO_INCREMENT: ${a.autoIncrement} -> ${b.autoIncrement}`);
  }
  if ((a.defaultValue || '') !== (b.defaultValue || '')) {
    changes.push(`default: ${a.defaultValue || 'none'} -> ${b.defaultValue || 'none'}`);
  }
  return changes;
}

export function computeSchemaDiff(
  base: CanonicalSchema,
  current: CanonicalSchema,
  dialect: SqlDialect
): SchemaDiffResult {
  const q = (name: string) => quoteIdent(name, dialect);
  const baseByName = new Map(base.tables.map((t) => [t.name, t]));
  const currByName = new Map(current.tables.map((t) => [t.name, t]));

  const tableDiffs: TableDiff[] = [];
  const upLines: string[] = [`-- Migration UP (${dialect.toUpperCase()})`];
  const downLines: string[] = [`-- Migration DOWN / Rollback (${dialect.toUpperCase()})`];
  const destructiveReasons: string[] = [];

  const summary = {
    tablesAdded: 0,
    tablesRemoved: 0,
    tablesModified: 0,
    columnsAdded: 0,
    columnsRemoved: 0,
    columnsModified: 0,
  };

  // Added tables
  for (const tbl of current.tables) {
    if (!baseByName.has(tbl.name)) {
      summary.tablesAdded++;
      tableDiffs.push({
        status: 'added',
        tableName: tbl.name,
        after: tbl,
        columnDiffs: tbl.columns.map((c) => ({
          status: 'added',
          columnName: c.name,
          changes: [`${c.type}${c.length ? `(${c.length})` : ''}`],
          after: c,
        })),
        fkAdded: current.foreignKeys.filter((f) => f.sourceTableId === tbl.id),
        fkRemoved: [],
      });
      upLines.push(compileTableDDL(tbl, current.foreignKeys, current.tables, dialect, current));
      downLines.push(`DROP TABLE IF EXISTS ${q(tbl.name)};`);
    }
  }

  // Removed tables
  for (const tbl of base.tables) {
    if (!currByName.has(tbl.name)) {
      summary.tablesRemoved++;
      destructiveReasons.push(`DROP TABLE "${tbl.name}" will permanently delete the table and all its rows.`);
      tableDiffs.push({
        status: 'removed',
        tableName: tbl.name,
        before: tbl,
        columnDiffs: [],
        fkAdded: [],
        fkRemoved: base.foreignKeys.filter((f) => f.sourceTableId === tbl.id),
      });
      upLines.push(`DROP TABLE IF EXISTS ${q(tbl.name)};`);
      downLines.push(compileTableDDL(tbl, base.foreignKeys, base.tables, dialect, base));
    }
  }

  // Modified tables
  for (const currTbl of current.tables) {
    const baseTbl = baseByName.get(currTbl.name);
    if (!baseTbl) continue;

    const baseCols = new Map(baseTbl.columns.map((c) => [c.name, c]));
    const currCols = new Map(currTbl.columns.map((c) => [c.name, c]));
    const columnDiffs: ColumnDiff[] = [];

    for (const c of currTbl.columns) {
      if (!baseCols.has(c.name)) {
        summary.columnsAdded++;
        columnDiffs.push({
          status: 'added',
          columnName: c.name,
          changes: [`${c.type}${c.length ? `(${c.length})` : ''}`],
          after: c,
        });
        const defClause = c.defaultValue ? ` DEFAULT ${c.defaultValue}` : '';
        const nullClause = c.notNull ? ' NOT NULL' : '';
        const addKw = dialect === 'mssql' ? 'ADD' : 'ADD COLUMN';
        upLines.push(
          `ALTER TABLE ${q(currTbl.name)} ${addKw} ${q(c.name)} ${mapDataType(c, dialect, current)}${nullClause}${defClause};`
        );
        downLines.push(`ALTER TABLE ${q(currTbl.name)} DROP COLUMN ${q(c.name)};`);
      }
    }

    for (const c of baseTbl.columns) {
      if (!currCols.has(c.name)) {
        summary.columnsRemoved++;
        destructiveReasons.push(
          `DROP COLUMN "${currTbl.name}.${c.name}" will permanently delete column data.`
        );
        columnDiffs.push({
          status: 'removed',
          columnName: c.name,
          changes: ['column removed'],
          before: c,
        });
        const defClause = c.defaultValue ? ` DEFAULT ${c.defaultValue}` : '';
        const nullClause = c.notNull ? ' NOT NULL' : '';
        const addKw = dialect === 'mssql' ? 'ADD' : 'ADD COLUMN';
        upLines.push(`ALTER TABLE ${q(currTbl.name)} DROP COLUMN ${q(c.name)};`);
        downLines.push(
          `ALTER TABLE ${q(currTbl.name)} ${addKw} ${q(c.name)} ${mapDataType(c, dialect, base)}${nullClause}${defClause};`
        );
      }
    }

    for (const c of currTbl.columns) {
      const b = baseCols.get(c.name);
      if (!b) continue;
      const changes = compareColumns(b, c);
      if (changes.length > 0) {
        summary.columnsModified++;
        columnDiffs.push({
          status: 'modified',
          columnName: c.name,
          changes,
          before: b,
          after: c,
        });

        if (dialect === 'postgres') {
          upLines.push(
            `ALTER TABLE ${q(currTbl.name)} ALTER COLUMN ${q(c.name)} TYPE ${mapDataType(c, dialect, current)};`
          );
          if (b.notNull !== c.notNull) {
            upLines.push(
              `ALTER TABLE ${q(currTbl.name)} ALTER COLUMN ${q(c.name)} ${c.notNull ? 'SET' : 'DROP'} NOT NULL;`
            );
          }
          downLines.push(
            `ALTER TABLE ${q(currTbl.name)} ALTER COLUMN ${q(c.name)} TYPE ${mapDataType(b, dialect, base)};`
          );
        } else if (dialect === 'mysql' || dialect === 'mariadb') {
          upLines.push(
            `ALTER TABLE ${q(currTbl.name)} MODIFY COLUMN ${q(c.name)} ${mapDataType(c, dialect, current)}${c.notNull ? ' NOT NULL' : ''}${c.defaultValue ? ` DEFAULT ${c.defaultValue}` : ''};`
          );
          downLines.push(
            `ALTER TABLE ${q(currTbl.name)} MODIFY COLUMN ${q(c.name)} ${mapDataType(b, dialect, base)}${b.notNull ? ' NOT NULL' : ''}${b.defaultValue ? ` DEFAULT ${b.defaultValue}` : ''};`
          );
        } else if (dialect === 'mssql') {
          upLines.push(
            `ALTER TABLE ${q(currTbl.name)} ALTER COLUMN ${q(c.name)} ${mapDataType(c, dialect, current)}${c.notNull ? ' NOT NULL' : ' NULL'};`
          );
          downLines.push(
            `ALTER TABLE ${q(currTbl.name)} ALTER COLUMN ${q(c.name)} ${mapDataType(b, dialect, base)}${b.notNull ? ' NOT NULL' : ' NULL'};`
          );
        } else if (dialect === 'oracle') {
          upLines.push(
            `ALTER TABLE ${q(currTbl.name)} MODIFY (${q(c.name)} ${mapDataType(c, dialect, current)});`
          );
          downLines.push(
            `ALTER TABLE ${q(currTbl.name)} MODIFY (${q(c.name)} ${mapDataType(b, dialect, base)});`
          );
        } else {
          upLines.push(
            `-- SQLite requires table recreation to modify "${currTbl.name}.${c.name}" (${changes.join('; ')})`
          );
          downLines.push(
            `-- SQLite requires table recreation to revert "${currTbl.name}.${c.name}"`
          );
        }
      }
    }

    // FK diffs for this table
    const baseFks = base.foreignKeys.filter((f) => f.sourceTableId === baseTbl.id);
    const currFks = current.foreignKeys.filter((f) => f.sourceTableId === currTbl.id);
    const fkAdded = currFks.filter((cf) => !baseFks.some((bf) => bf.name === cf.name));
    const fkRemoved = baseFks.filter((bf) => !currFks.some((cf) => cf.name === bf.name));

    for (const fk of fkAdded) {
      const tgt = current.tables.find((t) => t.id === fk.targetTableId);
      if (tgt && dialect !== 'sqlite') {
        upLines.push(
          `ALTER TABLE ${q(currTbl.name)} ADD CONSTRAINT ${q(fk.name)} FOREIGN KEY (${q(fk.sourceColumn)}) REFERENCES ${q(tgt.name)} (${q(fk.targetColumn)}) ON DELETE ${fk.onDelete};`
        );
        downLines.push(
          `ALTER TABLE ${q(currTbl.name)} DROP ${dialect === 'mysql' || dialect === 'mariadb' ? 'FOREIGN KEY' : 'CONSTRAINT'} ${q(fk.name)};`
        );
      }
    }

    for (const fk of fkRemoved) {
      const tgt = base.tables.find((t) => t.id === fk.targetTableId);
      if (tgt && dialect !== 'sqlite') {
        upLines.push(
          `ALTER TABLE ${q(currTbl.name)} DROP ${dialect === 'mysql' || dialect === 'mariadb' ? 'FOREIGN KEY' : 'CONSTRAINT'} ${q(fk.name)};`
        );
        downLines.push(
          `ALTER TABLE ${q(currTbl.name)} ADD CONSTRAINT ${q(fk.name)} FOREIGN KEY (${q(fk.sourceColumn)}) REFERENCES ${q(tgt.name)} (${q(fk.targetColumn)}) ON DELETE ${fk.onDelete};`
        );
      }
    }

    if (columnDiffs.length > 0 || fkAdded.length > 0 || fkRemoved.length > 0) {
      summary.tablesModified++;
      tableDiffs.push({
        status: 'modified',
        tableName: currTbl.name,
        before: baseTbl,
        after: currTbl,
        columnDiffs,
        fkAdded,
        fkRemoved,
      });
    }
  }

  const hasChanges = tableDiffs.length > 0;
  return {
    tableDiffs,
    hasChanges,
    hasDestructiveChanges: destructiveReasons.length > 0,
    destructiveReasons,
    upSql: hasChanges ? upLines.join('\n\n') : '-- No schema changes detected compared to baseline.',
    downSql: hasChanges ? downLines.join('\n\n') : '-- No rollback statements required.',
    summary,
  };
}
