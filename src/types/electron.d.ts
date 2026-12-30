import type {
  CanonicalSchema,
  ConnectionEngine,
  ConnectionProfile,
  QueryResult,
  RowRecord,
} from './schema';

export type SupportedNativeEngine = 'postgres' | 'mysql' | 'mariadb' | 'mssql' | 'sqlite';

export type SqlParam = string | number | boolean | null;

export interface DesktopRuntimeInfo {
  isElectron: true;
  platform: string;
  arch: string;
  versions: {
    electron: string;
    node: string;
    chrome: string;
  };
  engines: SupportedNativeEngine[];
}

export interface DbTestResult {
  ok: boolean;
  engine: ConnectionEngine;
  latencyMs: number;
  serverVersion?: string;
  message: string;
}

export interface DbConnectResult {
  ok: boolean;
  profileId: string;
  engine?: ConnectionEngine;
  serverVersion?: string;
  latencyMs: number;
  message: string;
}

export interface DbQueryRequest {
  profile: ConnectionProfile;
  sql: string;
  params?: SqlParam[];
  maxRows?: number;
  timeoutMs?: number;
}

export interface DbQueryResponse {
  ok: boolean;
  columns: string[];
  rows: RowRecord[];
  rowCount: number;
  truncated: boolean;
  affectedRows?: number;
  durationMs: number;
  statementType: QueryResult['statementType'];
  message: string;
  error?: string;
}

export interface IntrospectedTable {
  name: string;
  schema?: string;
  type: 'table' | 'view';
}

export interface IntrospectedColumn {
  table: string;
  schema?: string;
  name: string;
  dataType: string;
  nullable: boolean;
  isPrimaryKey: boolean;
  defaultValue?: string | null;
}

export interface DbIntrospectResponse {
  ok: boolean;
  tables: IntrospectedTable[];
  columns: IntrospectedColumn[];
  message?: string;
  error?: string;
}

export interface DbCanonicalIntrospectResponse {
  ok: boolean;
  schema?: CanonicalSchema;
  message?: string;
  error?: string;
}

export interface DbMigrationResult {
  ok: boolean;
  appliedCount: number;
  rolledBack: boolean;
  durationMs: number;
  message: string;
  error?: string;
}

export interface SaveFileDialogResult {
  ok: boolean;
  canceled?: boolean;
  filePath?: string;
  error?: string;
}

export interface SecretsSaveResult {
  ok: boolean;
  error?: string;
}

export interface SecretsGetResult {
  ok: boolean;
  password?: string | null;
  error?: string;
}

export interface DbForgeDesktopAPI {
  isDesktop: true;
  // Flat legacy API preserved for existing callers
  getRuntimeInfo: () => Promise<DesktopRuntimeInfo>;
  testConnection: (profile: ConnectionProfile) => Promise<DbTestResult>;
  executeQuery: (request: DbQueryRequest) => Promise<DbQueryResponse>;
  listTables: (profile: ConnectionProfile) => Promise<DbIntrospectResponse>;
  disconnect: (profileId: string) => Promise<{ ok: boolean }>;
  pickSqliteFile: () => Promise<string | null>;
  saveProjectDialog: (defaultName: string, content: string) => Promise<SaveFileDialogResult>;

  // Structured namespaces
  db: {
    testConnection: (profile: ConnectionProfile) => Promise<DbTestResult>;
    connect: (profileId: string, profile: ConnectionProfile) => Promise<DbConnectResult>;
    disconnect: (profileId: string) => Promise<{ ok: boolean }>;
    executeQuery: (
      profileId: string,
      sql: string,
      params?: SqlParam[]
    ) => Promise<DbQueryResponse>;
    introspectSchema: (profileId: string) => Promise<DbCanonicalIntrospectResponse>;
    applyMigration: (profileId: string, statements: string[]) => Promise<DbMigrationResult>;
  };
  file: {
    openSqliteDialog: () => Promise<string | null>;
    saveExportDialog: (defaultName: string, content: string) => Promise<SaveFileDialogResult>;
  };
  secrets: {
    savePassword: (profileId: string, password: string) => Promise<SecretsSaveResult>;
    getPassword: (profileId: string) => Promise<SecretsGetResult>;
  };
}

declare global {
  interface Window {
    dbforge?: DbForgeDesktopAPI;
  }
}

export {};
