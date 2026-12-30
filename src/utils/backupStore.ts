import type { DatabaseProject } from '../types/schema';
import { sanitizeProjectForStorage } from './securityHelpers';

export const BACKUPS_STORAGE_KEY = 'dbforge_studio_backups_v1';
export const MAX_BACKUPS = 10;

export interface ProjectBackupRecord {
  id: string;
  projectId: string;
  projectName: string;
  dialect: DatabaseProject['dialect'];
  reason: 'auto' | 'manual' | 'pre-restore' | 'pre-reset';
  createdAt: string;
  tableCount: number;
  rowCount: number;
  snapshot: DatabaseProject;
}

function countRows(project: DatabaseProject): number {
  return Object.values(project.sampleRows || {}).reduce(
    (sum, list) => sum + (Array.isArray(list) ? list.length : 0),
    0
  );
}

export function createBackupRecord(
  project: DatabaseProject,
  reason: ProjectBackupRecord['reason'] = 'manual',
  nowIso = new Date().toISOString()
): ProjectBackupRecord {
  // Always strip connection passwords before persisting backups
  const sanitized = sanitizeProjectForStorage(structuredClone(project), false);
  return {
    id: `bak_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    projectId: project.id,
    projectName: project.name,
    dialect: project.dialect,
    reason,
    createdAt: nowIso,
    tableCount: project.schema.tables.length,
    rowCount: countRows(project),
    snapshot: sanitized,
  };
}

export function appendBackup(
  existing: ProjectBackupRecord[],
  record: ProjectBackupRecord,
  maxItems = MAX_BACKUPS
): ProjectBackupRecord[] {
  return [record, ...existing].slice(0, maxItems);
}

export function loadBackupsFromStorage(): ProjectBackupRecord[] {
  try {
    const raw = localStorage.getItem(BACKUPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (b): b is ProjectBackupRecord =>
        Boolean(b) &&
        typeof b === 'object' &&
        typeof b.id === 'string' &&
        typeof b.projectId === 'string' &&
        Boolean(b.snapshot)
    );
  } catch {
    return [];
  }
}

export function saveBackupsToStorage(backups: ProjectBackupRecord[]): boolean {
  try {
    localStorage.setItem(BACKUPS_STORAGE_KEY, JSON.stringify(backups.slice(0, MAX_BACKUPS)));
    return true;
  } catch {
    // Attempt saving a smaller rolling window if quota is tight
    try {
      localStorage.setItem(BACKUPS_STORAGE_KEY, JSON.stringify(backups.slice(0, 3)));
      return true;
    } catch {
      return false;
    }
  }
}
