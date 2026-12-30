import { contextBridge, ipcRenderer } from 'electron';
import type { ConnectionProfile } from '../src/types/schema';
import type {
  DbCanonicalIntrospectResponse,
  DbConnectResult,
  DbForgeDesktopAPI,
  DbIntrospectResponse,
  DbMigrationResult,
  DbQueryRequest,
  DbQueryResponse,
  DbTestResult,
  DesktopRuntimeInfo,
  SaveFileDialogResult,
  SecretsGetResult,
  SecretsSaveResult,
  SqlParam,
} from '../src/types/electron';

const desktopApi: DbForgeDesktopAPI = {
  isDesktop: true,

  // Legacy flat methods preserved for compatibility
  getRuntimeInfo: (): Promise<DesktopRuntimeInfo> =>
    ipcRenderer.invoke('db:get-runtime-info'),

  testConnection: (profile: ConnectionProfile): Promise<DbTestResult> =>
    ipcRenderer.invoke('db:test-connection', profile),

  executeQuery: (request: DbQueryRequest): Promise<DbQueryResponse> =>
    ipcRenderer.invoke('db:execute-query', request),

  listTables: (profile: ConnectionProfile): Promise<DbIntrospectResponse> =>
    ipcRenderer.invoke('db:list-tables', profile),

  disconnect: (profileId: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('db:disconnect', profileId),

  pickSqliteFile: (): Promise<string | null> =>
    ipcRenderer.invoke('db:pick-sqlite-file'),

  saveProjectDialog: (defaultName: string, content: string): Promise<SaveFileDialogResult> =>
    ipcRenderer.invoke('app:save-file', { defaultName, content }),

  // Structured namespaces
  db: {
    testConnection: (profile: ConnectionProfile): Promise<DbTestResult> =>
      ipcRenderer.invoke('db:test-connection', profile),

    connect: (profileId: string, profile: ConnectionProfile): Promise<DbConnectResult> =>
      ipcRenderer.invoke('db:connect', profileId, profile),

    disconnect: (profileId: string): Promise<{ ok: boolean }> =>
      ipcRenderer.invoke('db:disconnect', profileId),

    executeQuery: (
      profileId: string,
      sql: string,
      params?: SqlParam[]
    ): Promise<DbQueryResponse> =>
      ipcRenderer.invoke('db:execute-by-id', profileId, sql, params),

    introspectSchema: (profileId: string): Promise<DbCanonicalIntrospectResponse> =>
      ipcRenderer.invoke('db:introspect-schema', profileId),

    applyMigration: (profileId: string, statements: string[]): Promise<DbMigrationResult> =>
      ipcRenderer.invoke('db:apply-migration', profileId, statements),
  },
  file: {
    openSqliteDialog: (): Promise<string | null> =>
      ipcRenderer.invoke('db:pick-sqlite-file'),

    saveExportDialog: (defaultName: string, content: string): Promise<SaveFileDialogResult> =>
      ipcRenderer.invoke('app:save-file', { defaultName, content }),
  },
  secrets: {
    savePassword: (profileId: string, password: string): Promise<SecretsSaveResult> =>
      ipcRenderer.invoke('secrets:save-password', profileId, password),

    getPassword: (profileId: string): Promise<SecretsGetResult> =>
      ipcRenderer.invoke('secrets:get-password', profileId),
  },
};

contextBridge.exposeInMainWorld('dbforge', desktopApi);
