import type { ConnectionProfile } from '../types/schema';
import type {
  DbCanonicalIntrospectResponse,
  DbConnectResult,
  DbForgeDesktopAPI,
  DbMigrationResult,
  DbQueryResponse,
  DbTestResult,
  SaveFileDialogResult,
  SecretsGetResult,
  SecretsSaveResult,
  SqlParam,
} from '../types/electron';
import { isEngineSupportedNatively } from '../utils/desktopBridge';

export { isEngineSupportedNatively };

export function isDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.dbforge?.isDesktop);
}

export function getRuntimeApi(): DbForgeDesktopAPI | null {
  if (typeof window === 'undefined') return null;
  return window.dbforge ?? null;
}

export async function desktopTestConnection(
  profile: ConnectionProfile
): Promise<DbTestResult | null> {
  const api = getRuntimeApi();
  if (!api) return null;
  return api.db?.testConnection
    ? api.db.testConnection(profile)
    : api.testConnection(profile);
}

export async function desktopConnect(
  profileId: string,
  profile: ConnectionProfile
): Promise<DbConnectResult | null> {
  const api = getRuntimeApi();
  if (!api?.db?.connect) return null;
  return api.db.connect(profileId, profile);
}

export async function desktopDisconnect(profileId: string): Promise<boolean> {
  const api = getRuntimeApi();
  if (!api) return false;
  const res = api.db?.disconnect
    ? await api.db.disconnect(profileId)
    : await api.disconnect(profileId);
  return Boolean(res?.ok);
}

export async function desktopExecuteQuery(
  profileId: string,
  sql: string,
  params?: SqlParam[]
): Promise<DbQueryResponse | null> {
  const api = getRuntimeApi();
  if (!api?.db?.executeQuery) return null;
  return api.db.executeQuery(profileId, sql, params);
}

export async function desktopIntrospectSchema(
  profileId: string
): Promise<DbCanonicalIntrospectResponse | null> {
  const api = getRuntimeApi();
  if (!api?.db?.introspectSchema) return null;
  return api.db.introspectSchema(profileId);
}

export async function desktopApplyMigration(
  profileId: string,
  statements: string[]
): Promise<DbMigrationResult | null> {
  const api = getRuntimeApi();
  if (!api?.db?.applyMigration) return null;
  return api.db.applyMigration(profileId, statements);
}

export async function desktopOpenSqliteDialog(): Promise<string | null> {
  const api = getRuntimeApi();
  if (!api) return null;
  return api.file?.openSqliteDialog ? api.file.openSqliteDialog() : api.pickSqliteFile();
}

export async function desktopSaveExportDialog(
  defaultName: string,
  content: string
): Promise<SaveFileDialogResult | null> {
  const api = getRuntimeApi();
  if (!api) return null;
  return api.file?.saveExportDialog
    ? api.file.saveExportDialog(defaultName, content)
    : api.saveProjectDialog(defaultName, content);
}

export async function desktopSavePassword(
  profileId: string,
  password: string
): Promise<SecretsSaveResult | null> {
  const api = getRuntimeApi();
  if (!api?.secrets?.savePassword) return null;
  return api.secrets.savePassword(profileId, password);
}

export async function desktopGetPassword(
  profileId: string
): Promise<SecretsGetResult | null> {
  const api = getRuntimeApi();
  if (!api?.secrets?.getPassword) return null;
  return api.secrets.getPassword(profileId);
}
