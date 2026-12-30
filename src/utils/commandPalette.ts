import type {
  CanonicalSchema,
  DatabaseProject,
  SavedQuery,
  WorkspaceTab,
} from '../types/schema';

export type CommandCategory =
  | 'Action'
  | 'Workspace'
  | 'Table'
  | 'Column'
  | 'View'
  | 'Enum'
  | 'Query'
  | 'Project';

export interface CommandPaletteItem {
  id: string;
  category: CommandCategory;
  title: string;
  subtitle?: string;
  shortcut?: string;
  keywords?: string;
}

export function buildCommandItems(params: {
  schema: CanonicalSchema;
  savedQueries: SavedQuery[];
  projects: DatabaseProject[];
  activeProjectId: string;
  canUndo: boolean;
  canRedo: boolean;
}): CommandPaletteItem[] {
  const items: CommandPaletteItem[] = [];

  // Core Actions
  items.push(
    { id: 'act:projects', category: 'Action', title: 'Switch or Create Project…', subtitle: 'Open project switcher & starter templates', keywords: 'template new blank switch' },
    { id: 'act:new-table', category: 'Action', title: 'Create New Table', subtitle: 'Add a table card to the ERD canvas', keywords: 'add table erd' },
    { id: 'act:new-view', category: 'Action', title: 'Create New SQL View', subtitle: 'Add a view and open the View Inspector', keywords: 'add view sql' },
    { id: 'act:new-enum', category: 'Action', title: 'Create New Enum Type', subtitle: 'Add an enum and open the Enum Inspector', keywords: 'add enum type' },
    { id: 'act:seed', category: 'Action', title: 'Generate Mock Data (Faker.js)', subtitle: 'Open Data Grid Faker.js generator with FK & check rules', keywords: 'mock seed faker sample rows populate' },
    { id: 'act:index-wizard', category: 'Action', title: 'Composite Index Wizard', subtitle: 'Build multi-column indexes with ESR & SQL preview', keywords: 'composite index optimize btree partial' },
    { id: 'act:export-erd', category: 'Action', title: 'Export ERD Diagram (PNG/SVG)', subtitle: 'Download high-resolution PNG or vector SVG image', keywords: 'export png svg image diagram high res' },
    { id: 'act:crash-test', category: 'Action', title: 'Run Database Crash Test', subtitle: 'Stress-test DDL, tables, FKs, views, and queries', keywords: 'crash test stress audit validate views queries' },
    { id: 'act:perf-audit', category: 'Action', title: 'Run Performance Audit', subtitle: 'Scan for missing PKs, unindexed FKs, and missing indexes', keywords: 'performance audit index foreign key primary key slow query optimize' },
    { id: 'act:copilot', category: 'Action', title: 'Toggle AI Copilot Drawer', subtitle: 'Open or close persistent chat assistant', shortcut: 'Ctrl+Shift+A', keywords: 'ai assistant chat' },
    { id: 'act:toggle-left', category: 'Action', title: 'Toggle Left Sidebar', subtitle: 'Show or hide Navigation & Schema Explorer panel', shortcut: 'Ctrl+B', keywords: 'panel collapse hide sidebar explorer navigation' },
    { id: 'act:toggle-bottom', category: 'Action', title: 'Toggle Bottom Drawer', subtitle: 'Show or hide Live SQL DDL, Console & Validation panel', shortcut: 'Ctrl+J', keywords: 'panel collapse hide bottom drawer ddl console logs' },
    { id: 'act:toggle-right', category: 'Action', title: 'Toggle Right Inspector', subtitle: 'Show or hide Table/Column/FK Properties panel', shortcut: 'Ctrl+Alt+B', keywords: 'panel collapse hide right inspector properties' },
    { id: 'act:toggle-zen', category: 'Action', title: 'Toggle Focus / Zen Mode', subtitle: 'Hide or restore all surrounding panels to maximize canvas', shortcut: 'Ctrl+Shift+Z', keywords: 'zen focus maximize fullscreen hide all panels' },
    { id: 'act:import-sql', category: 'Action', title: 'Import SQL DDL (Reverse Engineer)', subtitle: 'Parse CREATE TABLE scripts into ERD', keywords: 'reverse engineer paste sql' },
    { id: 'act:ddl', category: 'Action', title: 'Show Generated SQL DDL', subtitle: 'Expand bottom drawer to SQL DDL preview', keywords: 'compile schema sql' },
    { id: 'act:backup', category: 'Action', title: 'Create Backup Snapshot Now', subtitle: 'Store a password-free recovery backup point', keywords: 'backup restore recover snapshot safety' },
    { id: 'act:toggle-theme', category: 'Action', title: 'Toggle Dark / Light Theme', subtitle: 'Switch the studio interface theme', keywords: 'theme dark light mode appearance' },
    { id: 'act:save-file', category: 'Action', title: 'Save Project File (.dbbuilder.json)', subtitle: 'Download current project snapshot (passwords stripped)', keywords: 'export json backup' }
  );

  if (params.canUndo) {
    items.push({ id: 'act:undo', category: 'Action', title: 'Undo Schema Change', shortcut: 'Ctrl+Z', keywords: 'revert back' });
  }
  if (params.canRedo) {
    items.push({ id: 'act:redo', category: 'Action', title: 'Redo Schema Change', shortcut: 'Ctrl+Y', keywords: 'forward' });
  }

  // Workspaces
  const workspaces: { id: WorkspaceTab; label: string; desc: string }[] = [
    { id: 'overview', label: 'Overview Dashboard', desc: 'Health score, backups, roles, and activity' },
    { id: 'schema', label: 'Schema Designer (ERD)', desc: 'Visual tables, groups, and relations' },
    { id: 'connections', label: 'Connections', desc: 'Database connection profiles' },
    { id: 'sql', label: 'SQL Editor', desc: 'Run queries, history, and saved library' },
    { id: 'grid', label: 'Data Grid', desc: 'Edit rows, import CSV/JSON, generate seed data' },
    { id: 'diff', label: 'Diff & Migrations', desc: 'Compare snapshots, restore, and UP/DOWN scripts' },
    { id: 'export', label: 'Export Hub', desc: 'SQL, Prisma, Drizzle, Markdown, PDF docs' },
    { id: 'ai', label: 'AI Architect', desc: 'Prompt-to-DB, audits, and SQL assistant' },
    { id: 'training', label: 'Training Manual', desc: 'Interactive 6-lesson user guide' },
  ];
  for (const w of workspaces) {
    items.push({ id: `ws:${w.id}`, category: 'Workspace', title: w.label, subtitle: w.desc });
  }

  // Tables & Columns
  for (const tbl of params.schema.tables) {
    items.push({
      id: `tbl:${tbl.id}`,
      category: 'Table',
      title: tbl.name,
      subtitle: `${tbl.columns.length} cols${tbl.checks.length > 0 ? ` · ${tbl.checks.length} check` : ''}${tbl.comment ? ` — ${tbl.comment}` : ''}`,
    });
    for (const col of tbl.columns) {
      items.push({
        id: `col:${tbl.id}:${col.id}`,
        category: 'Column',
        title: `${tbl.name}.${col.name}`,
        subtitle: `${col.type}${col.length ? `(${col.length})` : ''}${col.primaryKey ? ' · PK' : ''}${col.enumName ? ` · enum:${col.enumName}` : ''}`,
      });
    }
  }

  // Views & Enums
  for (const v of params.schema.views) {
    items.push({
      id: `view:${v.id}`,
      category: 'View',
      title: v.name,
      subtitle: v.comment || 'SQL View',
    });
  }
  for (const en of params.schema.enums) {
    items.push({
      id: `enum:${en.id}`,
      category: 'Enum',
      title: en.name,
      subtitle: en.values.join(', '),
    });
  }

  // Saved Queries
  for (const q of params.savedQueries) {
    items.push({
      id: `query:${q.id}`,
      category: 'Query',
      title: q.title,
      subtitle: q.folder ? `[${q.folder}] ${q.sql.slice(0, 60)}` : q.sql.slice(0, 60),
    });
  }

  // Other Projects
  for (const p of params.projects) {
    if (p.id === params.activeProjectId) continue;
    items.push({
      id: `proj:${p.id}`,
      category: 'Project',
      title: p.name,
      subtitle: `${p.dialect.toUpperCase()} · ${p.schema.tables.length} tables`,
    });
  }

  return items;
}

export function filterCommandItems(
  items: CommandPaletteItem[],
  query: string,
  limit = 40
): CommandPaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    // Show Actions, Workspaces, Projects, Tables, Views, Enums first without flooding columns
    return items.filter((item) => item.category !== 'Column').slice(0, limit);
  }

  const scored: { item: CommandPaletteItem; score: number }[] = [];
  for (const item of items) {
    const titleL = item.title.toLowerCase();
    const subL = (item.subtitle || '').toLowerCase();
    const kwL = (item.keywords || '').toLowerCase();
    const catL = item.category.toLowerCase();

    let score = 0;
    if (titleL === q) score = 100;
    else if (titleL.startsWith(q)) score = 80;
    else if (titleL.includes(q)) score = 60;
    else if (catL.includes(q)) score = 45;
    else if (subL.includes(q) || kwL.includes(q)) score = 35;

    if (score > 0) {
      // Slight preference for actions/tables over individual columns when tied
      if (item.category === 'Action' || item.category === 'Table') score += 5;
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
  return scored.slice(0, limit).map((s) => s.item);
}
