export type SqlDialect = 'postgres' | 'mysql' | 'mariadb' | 'sqlite' | 'mssql' | 'oracle';

export type ConnectionEngine =
  | 'postgres'
  | 'mysql'
  | 'mariadb'
  | 'sqlite'
  | 'mssql'
  | 'oracle'
  | 'mongodb'
  | 'redis';

export type AbstractDataType =
  | 'INT'
  | 'BIGINT'
  | 'DECIMAL'
  | 'VARCHAR'
  | 'TEXT'
  | 'BOOLEAN'
  | 'DATE'
  | 'DATETIME'
  | 'TIMESTAMP'
  | 'UUID'
  | 'JSON'
  | 'BLOB';

export type ReferentialAction = 'CASCADE' | 'SET NULL' | 'RESTRICT' | 'NO ACTION';

export type Cardinality = '1:1' | '1:N' | 'N:M';

export type WorkspaceTab =
  | 'overview'
  | 'schema'
  | 'connections'
  | 'sql'
  | 'grid'
  | 'diff'
  | 'export'
  | 'ai'
  | 'training';

export interface SchemaColumn {
  id: string;
  name: string;
  type: AbstractDataType;
  length?: string; // e.g. "255" or "12,2"
  primaryKey: boolean;
  autoIncrement: boolean;
  notNull: boolean;
  unique: boolean;
  defaultValue?: string;
  checkConstraint?: string;
  comment?: string;
  enumName?: string;
}

export interface SchemaIndex {
  id: string;
  name: string;
  columns: string[]; // column names
  unique: boolean;
  type?: 'BTREE' | 'HASH' | 'GIN';
  columnDirections?: ('ASC' | 'DESC')[];
  whereClause?: string;
}

export interface UniqueConstraint {
  id: string;
  name: string;
  columns: string[];
}

export interface CheckConstraint {
  id: string;
  name: string;
  expression: string;
}

export interface ForeignKey {
  id: string;
  name: string;
  sourceTableId: string;
  sourceColumn: string;
  targetTableId: string;
  targetColumn: string;
  cardinality: Cardinality;
  onDelete: ReferentialAction;
  onUpdate: ReferentialAction;
}

export interface SchemaTable {
  id: string;
  name: string;
  comment?: string;
  x: number;
  y: number;
  color?: string;
  columns: SchemaColumn[];
  indexes: SchemaIndex[];
  uniqueConstraints: UniqueConstraint[];
  checks: CheckConstraint[];
}

export interface SchemaEnum {
  id: string;
  name: string;
  values: string[];
}

export interface SchemaView {
  id: string;
  name: string;
  query: string;
  comment?: string;
}

export interface SchemaGroup {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

export interface CanonicalSchema {
  tables: SchemaTable[];
  foreignKeys: ForeignKey[];
  enums: SchemaEnum[];
  views: SchemaView[];
  groups?: SchemaGroup[];
}

export type RowRecord = Record<string, string | number | boolean | null>;

export interface SchemaSnapshot {
  id: string;
  label: string;
  createdAt: string;
  schema: CanonicalSchema;
}

export interface ConnectionProfile {
  id: string;
  name: string;
  engine: ConnectionEngine;
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  ssl: boolean;
  sshTunnel: boolean;
  sshHost?: string;
  sshPort?: number;
  sshUser?: string;
  readOnly: boolean;
  group?: string;
  lastTestedAt?: string;
  lastTestStatus?: 'simulated-ok' | 'invalid';
}

export interface SqlEditorTab {
  id: string;
  title: string;
  sql: string;
}

export interface SavedQuery {
  id: string;
  title: string;
  sql: string;
  description?: string;
  folder?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QueryHistoryEntry {
  id: string;
  sql: string;
  executedAt: string;
  durationMs: number;
  statementType: QueryResult['statementType'];
  rowCount: number;
  status: 'ok' | 'error';
  error?: string;
}

export interface DatabaseProject {
  version: string;
  id: string;
  name: string;
  description?: string;
  dialect: SqlDialect;
  updatedAt: string;
  schema: CanonicalSchema;
  sampleRows: Record<string, RowRecord[]>;
  snapshots: SchemaSnapshot[];
  connections: ConnectionProfile[];
  savedQueries?: SavedQuery[];
  queryHistory?: QueryHistoryEntry[];
  aiHistory?: import('./ai').AiChangeHistoryEntry[];
  copilotMessages?: import('./ai').AiCopilotMessage[];
}

export interface ValidationIssue {
  id: string;
  severity: 'error' | 'warning';
  tableId?: string;
  tableName?: string;
  columnName?: string;
  message: string;
  suggestion?: string;
}

export interface ConsoleLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'success' | 'warning' | 'error';
  message: string;
  detail?: string;
  durationMs?: number;
}

export interface QueryResult {
  columns: string[];
  rows: RowRecord[];
  rowCount: number;
  affectedRows?: number;
  durationMs: number;
  message: string;
  statementType: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'DDL' | 'ERROR';
  error?: string;
}

export const ABSTRACT_DATA_TYPES: AbstractDataType[] = [
  'INT',
  'BIGINT',
  'DECIMAL',
  'VARCHAR',
  'TEXT',
  'BOOLEAN',
  'DATE',
  'DATETIME',
  'TIMESTAMP',
  'UUID',
  'JSON',
  'BLOB',
];

export const DIALECT_OPTIONS: { id: SqlDialect; label: string; shortLabel: string }[] = [
  { id: 'postgres', label: 'PostgreSQL', shortLabel: 'PostgreSQL' },
  { id: 'mysql', label: 'MySQL', shortLabel: 'MySQL' },
  { id: 'mariadb', label: 'MariaDB', shortLabel: 'MariaDB' },
  { id: 'sqlite', label: 'SQLite', shortLabel: 'SQLite' },
  { id: 'mssql', label: 'SQL Server (MSSQL)', shortLabel: 'SQL Server' },
  { id: 'oracle', label: 'Oracle', shortLabel: 'Oracle' },
];

export const REFERENTIAL_ACTIONS: ReferentialAction[] = [
  'CASCADE',
  'SET NULL',
  'RESTRICT',
  'NO ACTION',
];

export const CARDINALITIES: Cardinality[] = ['1:1', '1:N', 'N:M'];

export const DEFAULT_PORTS: Record<ConnectionEngine, number> = {
  postgres: 5432,
  mysql: 3306,
  mariadb: 3306,
  sqlite: 0,
  mssql: 1433,
  oracle: 1521,
  mongodb: 27017,
  redis: 6379,
};

export function createId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getPrimaryKeyColumns(table: SchemaTable): SchemaColumn[] {
  return table.columns.filter((c) => c.primaryKey);
}
