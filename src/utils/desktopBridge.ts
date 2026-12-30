import type { ConnectionEngine } from '../types/schema';
import type { DbForgeDesktopAPI, SupportedNativeEngine } from '../types/electron';

const NATIVE_ENGINE_SET = new Set<ConnectionEngine>([
  'postgres',
  'mysql',
  'mariadb',
  'mssql',
  'sqlite',
]);

export function getDesktopBridge(): DbForgeDesktopAPI | null {
  if (typeof window === 'undefined') return null;
  return window.dbforge ?? null;
}

export function isEngineSupportedNatively(
  engine: ConnectionEngine
): engine is SupportedNativeEngine {
  return NATIVE_ENGINE_SET.has(engine);
}
