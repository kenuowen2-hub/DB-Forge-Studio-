import { contextBridge, ipcRenderer } from 'electron';
import type { ConnectionProfile } from '../src/types/schema';
import type {
  DbForgeDesktopAPI,
  DbIntrospectResponse,
  DbQueryRequest,
  DbQueryResponse,
  DbTestResult,
  DesktopRuntimeInfo,
  SaveFileDialogResult,
} from '../src/types/electron';

const desktopApi: DbForgeDesktopAPI = {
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
};

contextBridge.exposeInMainWorld('dbforge', desktopApi);
