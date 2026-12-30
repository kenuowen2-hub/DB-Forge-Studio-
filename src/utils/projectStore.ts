import { createId, type DatabaseProject } from '../types/schema';

export function upsertProject(
  projects: DatabaseProject[],
  project: DatabaseProject
): DatabaseProject[] {
  const idx = projects.findIndex((p) => p.id === project.id);
  if (idx === -1) return [project, ...projects];
  const next = [...projects];
  next[idx] = project;
  return next;
}

export function duplicateProjectRecord(source: DatabaseProject): DatabaseProject {
  const cloned = structuredClone(source);
  cloned.id = createId('proj');
  cloned.name = `${source.name} (Copy)`;
  cloned.updatedAt = new Date().toISOString();
  return cloned;
}

export function removeProjectById(
  projects: DatabaseProject[],
  id: string
): { projects: DatabaseProject[]; nextActiveId: string | null } {
  const remaining = projects.filter((p) => p.id !== id);
  return {
    projects: remaining,
    nextActiveId: remaining[0]?.id ?? null,
  };
}

export function countProjectRows(project: DatabaseProject): number {
  return Object.values(project.sampleRows ?? {}).reduce(
    (sum, rows) => sum + (Array.isArray(rows) ? rows.length : 0),
    0
  );
}
