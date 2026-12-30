import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createSampleProject } from './data/sampleProject';
import { createProjectFromTemplate, type ProjectTemplateId } from './data/projectTemplates';
import {
  duplicateProjectRecord,
  removeProjectById,
  upsertProject,
} from './utils/projectStore';
import {
  buildCommandItems,
  type CommandPaletteItem,
} from './utils/commandPalette';
import { compileSchemaDDL, validateSchema } from './compilers/sqlCompiler';
import { computeSchemaDiff } from './utils/schemaDiff';
import { copyToClipboard, downloadTextFile, isValidProjectFile } from './utils/download';
import { sanitizeProjectForStorage } from './utils/securityHelpers';
import {
  appendBackup,
  createBackupRecord,
  loadBackupsFromStorage,
  saveBackupsToStorage,
  type ProjectBackupRecord,
} from './utils/backupStore';
import {
  WORKSPACE_ROLE_POLICIES,
  loadWorkspaceRole,
  saveWorkspaceRole,
  type WorkspaceRole,
} from './utils/rolePolicy';
import {
  loadPanelLayout,
  savePanelLayout,
  setSinglePanelVisibility,
  toggleSinglePanel,
  toggleZenMode,
  type PanelKey,
  type PersistedPanelLayout,
} from './utils/panelLayout';
import { ChevronLeft, ChevronRight, ChevronUp, Minimize2 } from 'lucide-react';
import {
  createId,
  type CanonicalSchema,
  type ConnectionProfile,
  type ConsoleLogEntry,
  type DatabaseProject,
  type ForeignKey,
  type QueryHistoryEntry,
  type RowRecord,
  type SavedQuery,
  type SchemaEnum,
  type SchemaGroup,
  type SchemaIndex,
  type SchemaSnapshot,
  type SchemaTable,
  type SchemaView,
  type SqlDialect,
  type SqlEditorTab,
  type WorkspaceTab,
} from './types/schema';
import { TopToolbar } from './components/TopToolbar';
import { LeftSidebar } from './components/LeftSidebar';
import { ErdCanvas, TABLE_CARD_WIDTH } from './components/ErdCanvas';
import { RightInspector } from './components/RightInspector';
import { BottomDrawer, type DrawerTab } from './components/BottomDrawer';
import { ConnectionsView } from './components/ConnectionsView';
import { SqlEditorView } from './components/SqlEditorView';
import { DataGridView } from './components/DataGridView';
import { DiffMigrationsView } from './components/DiffMigrationsView';
import { ExportHubView } from './components/ExportHubView';
import { ReverseEngineerModal } from './components/ReverseEngineerModal';
import { ToastContainer, type ToastItem } from './components/ToastContainer';
import { AiArchitectView } from './components/AiArchitectView';
import { AiCopilotDrawer } from './components/AiCopilotDrawer';
import {
  AiDestructiveConfirmModal,
  AiGeneratedPreviewModal,
} from './components/AiPreviewModal';
import { ProjectSwitcherModal } from './components/ProjectSwitcherModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { CompositeIndexWizardModal } from './components/CompositeIndexWizardModal';
import { ErdExportModal } from './components/ErdExportModal';
import { OverviewDashboardView } from './components/OverviewDashboardView';
import { TrainingManualView } from './components/TrainingManualView';
import {
  applyAiPatches,
  deepClone,
  fetchAiStatus,
  mergeGeneratedSchema,
} from './services/aiSchemaService';
import {
  DEFAULT_AI_MODEL,
  type AiChangeHistoryEntry,
  type AiCopilotMessage,
  type AiGeneratedSchemaPayload,
  type AiModelId,
  type AiPatchOperation,
  type AiThinkingLevel,
  type AiWorkspaceMode,
} from './types/ai';

const STORAGE_KEY = 'dbforge_studio_project_v1';
const PROJECTS_STORAGE_KEY = 'dbforge_studio_projects_v1';
const ACTIVE_PROJECT_KEY = 'dbforge_studio_active_project_id_v1';
const THEME_STORAGE_KEY = 'dbforge_studio_theme_v1';

const TABLE_COLORS = ['#3B82F6', '#10B981', '#38BDF8', '#F59E0B', '#A78BFA', '#EC4899'];

function loadInitialWorkspace(): { projects: DatabaseProject[]; activeProjectId: string } {
  try {
    const rawList = localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (rawList) {
      const parsedList = JSON.parse(rawList);
      if (Array.isArray(parsedList) && parsedList.length > 0 && parsedList.every(isValidProjectFile)) {
        const storedActive = localStorage.getItem(ACTIVE_PROJECT_KEY);
        const match = parsedList.find((p: DatabaseProject) => p.id === storedActive);
        return {
          projects: parsedList,
          activeProjectId: match ? match.id : parsedList[0].id,
        };
      }
    }
    const rawSingle = localStorage.getItem(STORAGE_KEY);
    if (rawSingle) {
      const parsed = JSON.parse(rawSingle);
      if (isValidProjectFile(parsed)) {
        return { projects: [parsed], activeProjectId: parsed.id };
      }
    }
  } catch {
    // Fallback to sample project
  }
  const sample = createSampleProject();
  return { projects: [sample], activeProjectId: sample.id };
}

function formatNowTime(): string {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function App() {
  const initialWorkspace = useMemo(() => loadInitialWorkspace(), []);
  const [projects, setProjects] = useState<DatabaseProject[]>(initialWorkspace.projects);
  const [activeProjectId, setActiveProjectId] = useState<string>(initialWorkspace.activeProjectId);

  const project = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const setProject = useCallback(
    (updater: DatabaseProject | ((prev: DatabaseProject) => DatabaseProject)) => {
      setProjects((prevList) => {
        const current = prevList.find((p) => p.id === activeProjectId) || prevList[0];
        const next = typeof updater === 'function' ? updater(current) : updater;
        return upsertProject(prevList, next);
      });
    },
    [activeProjectId]
  );

  const [past, setPast] = useState<CanonicalSchema[]>([]);
  const [future, setFuture] = useState<CanonicalSchema[]>([]);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('schema');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(
    () => project.schema.tables[0]?.id || null
  );
  const [selectedColumnId, setSelectedColumnId] = useState<string | null>(null);
  const [selectedFkId, setSelectedFkId] = useState<string | null>(null);
  const [selectedViewId, setSelectedViewId] = useState<string | null>(null);
  const [selectedEnumId, setSelectedEnumId] = useState<string | null>(null);

  const [panelLayout, setPanelLayout] = useState<PersistedPanelLayout>(() => loadPanelLayout());
  const leftSidebarOpen = panelLayout.visibility.leftSidebar;
  const rightInspectorOpen = panelLayout.visibility.rightInspector;
  const bottomDrawerOpen = panelLayout.visibility.bottomDrawer;
  const copilotOpen = panelLayout.visibility.aiCopilot;
  const zenMode = panelLayout.zenMode;

  const [drawerTab, setDrawerTab] = useState<DrawerTab>('ddl');
  const [includeSeeds, setIncludeSeeds] = useState(false);
  const [reverseModalOpen, setReverseModalOpen] = useState(false);
  const [projectSwitcherOpen, setProjectSwitcherOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [seedOpenRequest, setSeedOpenRequest] = useState(0);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [studioTheme, setStudioTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [workspaceRole, setWorkspaceRole] = useState<WorkspaceRole>(() => loadWorkspaceRole());
  const [backups, setBackups] = useState<ProjectBackupRecord[]>(() => loadBackupsFromStorage());
  const lastAutoBackupAtRef = useRef<number>(0);
  const rolePolicy = WORKSPACE_ROLE_POLICIES[workspaceRole];

  // AI Architect & Copilot state
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiModel, setAiModel] = useState<AiModelId>(DEFAULT_AI_MODEL);
  const [aiThinkingLevel, setAiThinkingLevel] = useState<AiThinkingLevel>('low');
  const [pendingGenerated, setPendingGenerated] = useState<AiGeneratedSchemaPayload | null>(null);
  const [pendingDestructive, setPendingDestructive] = useState<{
    mode: AiWorkspaceMode;
    summary: string;
    operations: AiPatchOperation[];
    model: AiModelId;
    baseSchemaFingerprint: string;
  } | null>(null);
  const [indexWizardOpen, setIndexWizardOpen] = useState(false);
  const [indexWizardTableId, setIndexWizardTableId] = useState<string | null>(null);
  const [erdExportOpen, setErdExportOpen] = useState(false);
  const [aiModeRequest, setAiModeRequest] = useState<{
    mode: AiWorkspaceMode;
    nonce: number;
  } | null>(null);

  const [sqlTabs, setSqlTabs] = useState<SqlEditorTab[]>(() => [
    {
      id: 'sqltab_default',
      title: 'Ledger Query',
      sql: `SELECT c.full_name, a.account_number, a.currency, a.balance, a.status\nFROM customers c\nINNER JOIN accounts a ON a.customer_id = c.id\nORDER BY a.balance DESC\nLIMIT 20;`,
    },
  ]);
  const [activeSqlTabId, setActiveSqlTabId] = useState('sqltab_default');

  const [logs, setLogs] = useState<ConsoleLogEntry[]>([
    {
      id: 'log_boot',
      timestamp: formatNowTime(),
      level: 'info',
      message: 'Loaded Core Ledger sample project (5 tables, 4 relationships).',
    },
  ]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const moveSnapshotRef = useRef<CanonicalSchema | null>(null);

  // Check server-side Gemini API readiness (no key exposed to client)
  useEffect(() => {
    let mounted = true;
    fetchAiStatus().then((status) => {
      if (mounted) {
        setAiConfigured(status.configured);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Persist multi-project store and active project to localStorage (connection passwords stripped)
  useEffect(() => {
    try {
      const safeProjects = projects.map((p) => sanitizeProjectForStorage(p, false));
      const safeActive = sanitizeProjectForStorage(project, false);
      localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(safeProjects));
      localStorage.setItem(ACTIVE_PROJECT_KEY, activeProjectId);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(safeActive));
    } catch {
      // Ignore storage quota errors
    }
  }, [projects, activeProjectId, project]);

  useEffect(() => {
    saveBackupsToStorage(backups);
  }, [backups]);

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, studioTheme);
    } catch {
      // Ignore storage errors
    }
  }, [studioTheme]);

  useEffect(() => {
    savePanelLayout(panelLayout);
  }, [panelLayout]);

  const handleTogglePanel = useCallback((panel: PanelKey) => {
    setPanelLayout((prev) => toggleSinglePanel(prev, panel));
  }, []);

  const handleSetPanel = useCallback((panel: PanelKey, visible: boolean) => {
    setPanelLayout((prev) => setSinglePanelVisibility(prev, panel, visible));
  }, []);

  const handleToggleZenMode = useCallback(() => {
    setPanelLayout((prev) => toggleZenMode(prev));
  }, []);

  // Throttled automatic backup on meaningful schema/row updates
  useEffect(() => {
    const now = Date.now();
    if (now - lastAutoBackupAtRef.current < 45000) return;
    lastAutoBackupAtRef.current = now;
    setBackups((prev) => appendBackup(prev, createBackupRecord(project, 'auto')));
  }, [project.schema, project.sampleRows]);

  const notify = useCallback(
    (title: string, type: ToastItem['type'] = 'info') => {
      const id = createId('toast');
      setToasts((prev) => [...prev.slice(-3), { id, title, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3200);
    },
    []
  );

  const addLog = useCallback(
    (level: ConsoleLogEntry['level'], message: string, durationMs?: number) => {
      setLogs((prev) => [
        { id: createId('log'), timestamp: formatNowTime(), level, message, durationMs },
        ...prev.slice(0, 99),
      ]);
    },
    []
  );

  const commitSchema = useCallback(
    (updater: (prev: CanonicalSchema) => CanonicalSchema) => {
      setProject((prev) => {
        const nextSchema = updater(prev.schema);
        setPast((p) => [...p.slice(-29), prev.schema]);
        setFuture([]);
        return {
          ...prev,
          schema: nextSchema,
          updatedAt: new Date().toISOString(),
        };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setFuture((f) => [project.schema, ...f.slice(0, 29)]);
      setProject((curr) => ({ ...curr, schema: previous, updatedAt: new Date().toISOString() }));
      notify('Undid last schema change', 'info');
      return prevPast.slice(0, -1);
    });
  }, [project.schema, notify]);

  const handleRedo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setPast((p) => [...p.slice(-29), project.schema]);
      setProject((curr) => ({ ...curr, schema: next, updatedAt: new Date().toISOString() }));
      notify('Redid schema change', 'info');
      return prevFuture.slice(1);
    });
  }, [project.schema, notify]);

  // Global keyboard shortcuts for Command Palette, Layout Panels, Zen Mode, AI Copilot, and Undo/Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const code = e.code;

      if (mod && key === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }

      const target = e.target as HTMLElement | null;
      const inInput =
        !target ||
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable;
      if (inInput) return;

      if (mod && e.altKey && !e.shiftKey && (code === 'KeyB' || key === 'b')) {
        e.preventDefault();
        handleTogglePanel('rightInspector');
        return;
      }

      if (mod && !e.altKey && !e.shiftKey && (code === 'KeyB' || key === 'b')) {
        e.preventDefault();
        handleTogglePanel('leftSidebar');
        return;
      }

      if (mod && !e.altKey && !e.shiftKey && (code === 'KeyJ' || key === 'j')) {
        e.preventDefault();
        handleTogglePanel('bottomDrawer');
        return;
      }

      if (mod && e.shiftKey && (code === 'KeyZ' || key === 'z')) {
        e.preventDefault();
        handleToggleZenMode();
        return;
      }

      if (mod && e.shiftKey && (code === 'KeyA' || key === 'a')) {
        e.preventDefault();
        handleTogglePanel('aiCopilot');
        return;
      }

      if (mod && !e.shiftKey && !e.altKey && (code === 'KeyZ' || key === 'z')) {
        e.preventDefault();
        handleUndo();
      } else if (mod && !e.shiftKey && !e.altKey && (code === 'KeyY' || key === 'y')) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleTogglePanel, handleToggleZenMode]);

  // Live DDL & validation
  const ddl = useMemo(
    () =>
      compileSchemaDDL(project.schema, project.dialect, {
        includeSeeds,
        sampleRows: project.sampleRows,
      }),
    [project.schema, project.dialect, includeSeeds, project.sampleRows]
  );

  const issues = useMemo(() => validateSchema(project.schema), [project.schema]);

  const hasDiffChanges = useMemo(() => {
    const latest = project.snapshots[0];
    if (!latest) return false;
    return computeSchemaDiff(latest.schema, project.schema, project.dialect).hasChanges;
  }, [project.snapshots, project.schema, project.dialect]);

  // Table / column / FK mutations
  const handleAddTable = () => {
    const index = project.schema.tables.length;
    const baseName = `new_table_${index + 1}`;
    const newTable: SchemaTable = {
      id: createId('tbl'),
      name: baseName,
      x: 80 + (index % 3) * 330,
      y: 80 + Math.floor(index / 3) * 280,
      color: TABLE_COLORS[index % TABLE_COLORS.length],
      columns: [
        {
          id: createId('col'),
          name: 'id',
          type: 'BIGINT',
          primaryKey: true,
          autoIncrement: true,
          notNull: true,
          unique: true,
        },
        {
          id: createId('col'),
          name: 'name',
          type: 'VARCHAR',
          length: '120',
          primaryKey: false,
          autoIncrement: false,
          notNull: true,
          unique: false,
        },
        {
          id: createId('col'),
          name: 'created_at',
          type: 'TIMESTAMP',
          primaryKey: false,
          autoIncrement: false,
          notNull: true,
          unique: false,
          defaultValue: 'CURRENT_TIMESTAMP',
        },
      ],
      indexes: [],
      uniqueConstraints: [],
      checks: [],
    };
    commitSchema((s) => ({ ...s, tables: [...s.tables, newTable] }));
    setSelectedTableId(newTable.id);
    setSelectedColumnId(null);
    setSelectedFkId(null);
    setActiveTab('schema');
    addLog('info', `Created table "${baseName}".`);
    notify(`Created table "${baseName}"`, 'success');
  };

  const handleDuplicateTable = (tableId: string) => {
    const src = project.schema.tables.find((t) => t.id === tableId);
    if (!src) return;
    const copy: SchemaTable = {
      ...deepClone(src),
      id: createId('tbl'),
      name: `${src.name}_copy`,
      x: src.x + 40,
      y: src.y + 40,
      columns: src.columns.map((c) => ({ ...c, id: createId('col') })),
      indexes: src.indexes.map((i) => ({ ...i, id: createId('idx') })),
    };
    commitSchema((s) => ({ ...s, tables: [...s.tables, copy] }));
    setSelectedTableId(copy.id);
    setSelectedFkId(null);
    notify(`Duplicated "${src.name}"`, 'success');
  };

  const handleDeleteTable = (tableId: string) => {
    const src = project.schema.tables.find((t) => t.id === tableId);
    if (!src) return;
    commitSchema((s) => ({
      ...s,
      tables: s.tables.filter((t) => t.id !== tableId),
      foreignKeys: s.foreignKeys.filter(
        (f) => f.sourceTableId !== tableId && f.targetTableId !== tableId
      ),
    }));
    if (selectedTableId === tableId) {
      setSelectedTableId(null);
      setSelectedColumnId(null);
    }
    addLog('warning', `Deleted table "${src.name}" and attached foreign keys.`);
    notify(`Deleted table "${src.name}"`, 'info');
  };

  const handleUpdateTable = (tableId: string, updater: (t: SchemaTable) => SchemaTable) => {
    commitSchema((s) => ({
      ...s,
      tables: s.tables.map((t) => (t.id === tableId ? updater(t) : t)),
    }));
  };

  const handleMoveTable = (tableId: string, x: number, y: number) => {
    if (!moveSnapshotRef.current) {
      moveSnapshotRef.current = project.schema;
    }
    setProject((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        tables: prev.schema.tables.map((t) => (t.id === tableId ? { ...t, x, y } : t)),
      },
    }));
  };

  const handleCommitMove = () => {
    if (moveSnapshotRef.current) {
      setPast((p) => [...p.slice(-29), moveSnapshotRef.current!]);
      setFuture([]);
      moveSnapshotRef.current = null;
    }
  };

  const handleAutoArrange = () => {
    commitSchema((s) => {
      const cols = Math.max(2, Math.min(3, Math.ceil(Math.sqrt(s.tables.length))));
      const colWidths = TABLE_CARD_WIDTH + 86;
      const arranged = s.tables.map((t, i) => ({
        ...t,
        x: 50 + (i % cols) * colWidths,
        y: 60 + Math.floor(i / cols) * 320,
      }));
      return { ...s, tables: arranged };
    });
    notify('Auto-arranged tables on canvas', 'info');
  };

  const handleAddGroup = (partial?: Partial<SchemaGroup>) => {
    const existing = project.schema.groups ?? [];
    const idx = existing.length;
    const group: SchemaGroup = {
      id: createId('grp'),
      name: partial?.name ?? `Domain Group ${idx + 1}`,
      x: partial?.x ?? 20 + idx * 40,
      y: partial?.y ?? 100 + idx * 30,
      width: partial?.width ?? 640,
      height: partial?.height ?? 340,
      color: partial?.color ?? TABLE_COLORS[idx % TABLE_COLORS.length],
    };
    commitSchema((s) => ({ ...s, groups: [...(s.groups ?? []), group] }));
    notify(`Created group "${group.name}"`, 'success');
  };

  const handleUpdateGroup = (
    groupId: string,
    patch: Partial<SchemaGroup>,
    commit = true
  ) => {
    if (commit) {
      commitSchema((s) => ({
        ...s,
        groups: (s.groups ?? []).map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
      }));
      return;
    }
    if (!moveSnapshotRef.current) {
      moveSnapshotRef.current = project.schema;
    }
    setProject((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        groups: (prev.schema.groups ?? []).map((g) =>
          g.id === groupId ? { ...g, ...patch } : g
        ),
      },
    }));
  };

  const handleMoveGroupWithTables = (
    groupId: string,
    dx: number,
    dy: number,
    memberIds: string[]
  ) => {
    if (!moveSnapshotRef.current) {
      moveSnapshotRef.current = project.schema;
    }
    const members = new Set(memberIds);
    setProject((prev) => ({
      ...prev,
      schema: {
        ...prev.schema,
        groups: (prev.schema.groups ?? []).map((g) =>
          g.id === groupId ? { ...g, x: g.x + dx, y: g.y + dy } : g
        ),
        tables: prev.schema.tables.map((t) =>
          members.has(t.id) ? { ...t, x: t.x + dx, y: t.y + dy } : t
        ),
      },
    }));
  };

  const handleDeleteGroup = (groupId: string) => {
    commitSchema((s) => ({
      ...s,
      groups: (s.groups ?? []).filter((g) => g.id !== groupId),
    }));
    notify('Removed group frame (tables kept)', 'info');
  };

  const handleCreateForeignKey = (
    sourceTableId: string,
    sourceColumn: string,
    targetTableId: string,
    targetColumn: string
  ) => {
    const src = project.schema.tables.find((t) => t.id === sourceTableId);
    const fk: ForeignKey = {
      id: createId('fk'),
      name: `fk_${src?.name || 'tbl'}_${sourceColumn}`,
      sourceTableId,
      sourceColumn,
      targetTableId,
      targetColumn,
      cardinality: '1:N',
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
    };
    commitSchema((s) => ({ ...s, foreignKeys: [...s.foreignKeys, fk] }));
    setSelectedFkId(fk.id);
    setSelectedTableId(null);
    addLog('success', `Added foreign key "${fk.name}".`);
    notify('Foreign key relationship created', 'success');
  };

  const handleUpdateFk = (fkId: string, updater: (fk: ForeignKey) => ForeignKey) => {
    commitSchema((s) => ({
      ...s,
      foreignKeys: s.foreignKeys.map((f) => (f.id === fkId ? updater(f) : f)),
    }));
  };

  const handleDeleteFk = (fkId: string) => {
    commitSchema((s) => ({
      ...s,
      foreignKeys: s.foreignKeys.filter((f) => f.id !== fkId),
    }));
    if (selectedFkId === fkId) setSelectedFkId(null);
    notify('Foreign key deleted', 'info');
  };

  const handleImportSql = (
    tables: SchemaTable[],
    foreignKeys: ForeignKey[],
    mode: 'merge' | 'replace'
  ) => {
    commitSchema((s) => {
      if (mode === 'replace') {
        return { ...s, tables, foreignKeys };
      }
      const offsetX = 60;
      const offsetY = s.tables.reduce((max, t) => Math.max(max, t.y + 320), 60);
      const shifted = tables.map((t, i) => ({
        ...t,
        x: offsetX + (i % 3) * 350,
        y: offsetY + Math.floor(i / 3) * 300,
      }));
      return {
        ...s,
        tables: [...s.tables, ...shifted],
        foreignKeys: [...s.foreignKeys, ...foreignKeys],
      };
    });
    if (tables[0]) setSelectedTableId(tables[0].id);
    setActiveTab('schema');
    addLog(
      'success',
      `Reverse-engineered ${tables.length} table(s) and ${foreignKeys.length} relationship(s).`
    );
    notify(`Imported ${tables.length} table(s) into ERD`, 'success');
  };

  const handleSaveProjectFile = () => {
    const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'project';
    const sanitized = sanitizeProjectForStorage(project, false);
    downloadTextFile(
      `${safeName}.dbbuilder.json`,
      JSON.stringify(sanitized, null, 2),
      'application/json'
    );
    addLog('success', `Saved password-free project file "${safeName}.dbbuilder.json".`);
    notify(`Saved ${safeName}.dbbuilder.json (passwords stripped)`, 'success');
  };

  const switchToProject = (target: DatabaseProject) => {
    setActiveProjectId(target.id);
    setPast([]);
    setFuture([]);
    setSelectedTableId(target.schema.tables[0]?.id || null);
    setSelectedColumnId(null);
    setSelectedFkId(null);
    setSelectedViewId(null);
    setSelectedEnumId(null);
    setActiveTab('schema');
  };

  const handleSelectProject = (id: string) => {
    const target = projects.find((p) => p.id === id);
    if (!target) return;
    switchToProject(target);
    addLog('info', `Switched to project "${target.name}".`);
    notify(`Opened "${target.name}"`, 'info');
  };

  const handleCreateFromTemplate = (
    templateId: ProjectTemplateId,
    options: { name: string; dialect: SqlDialect }
  ) => {
    const fresh = createProjectFromTemplate(templateId, options);
    // Ensure unique ID even when creating Core Ledger
    if (projects.some((p) => p.id === fresh.id)) {
      fresh.id = createId('proj');
    }
    setProjects((prev) => [fresh, ...prev]);
    switchToProject(fresh);
    addLog('success', `Created project "${fresh.name}" from template (${fresh.dialect.toUpperCase()}).`);
    notify(`Created "${fresh.name}"`, 'success');
  };

  const handleDuplicateProject = (id: string) => {
    const source = projects.find((p) => p.id === id);
    if (!source) return;
    const copy = duplicateProjectRecord(source);
    setProjects((prev) => [copy, ...prev]);
    notify(`Duplicated as "${copy.name}"`, 'success');
  };

  const handleDeleteProject = (id: string) => {
    const target = projects.find((p) => p.id === id);
    if (!target || projects.length <= 1) return;
    const { projects: remaining, nextActiveId } = removeProjectById(projects, id);
    setProjects(remaining);
    if (activeProjectId === id && nextActiveId) {
      const next = remaining.find((p) => p.id === nextActiveId);
      if (next) switchToProject(next);
    }
    addLog('warning', `Deleted project "${target.name}".`);
    notify(`Deleted "${target.name}"`, 'info');
  };

  // Views & Enums CRUD
  const handleAddView = () => {
    const idx = project.schema.views.length + 1;
    const firstTbl = project.schema.tables[0]?.name || 'users';
    const view: SchemaView = {
      id: createId('view'),
      name: `v_${firstTbl}_summary_${idx}`,
      comment: '',
      query: `SELECT *\nFROM ${firstTbl}\nLIMIT 100`,
    };
    commitSchema((s) => ({ ...s, views: [...s.views, view] }));
    setSelectedTableId(null);
    setSelectedColumnId(null);
    setSelectedFkId(null);
    setSelectedEnumId(null);
    setSelectedViewId(view.id);
    setActiveTab('schema');
    notify(`Created view "${view.name}"`, 'success');
  };

  const handleUpdateView = (viewId: string, updater: (v: SchemaView) => SchemaView) => {
    commitSchema((s) => ({
      ...s,
      views: s.views.map((v) => (v.id === viewId ? updater(v) : v)),
    }));
  };

  const handleDeleteView = (viewId: string) => {
    const target = project.schema.views.find((v) => v.id === viewId);
    commitSchema((s) => ({
      ...s,
      views: s.views.filter((v) => v.id !== viewId),
    }));
    if (selectedViewId === viewId) setSelectedViewId(null);
    notify(`Deleted view "${target?.name || ''}"`, 'info');
  };

  const handleRunViewSql = (view: SchemaView) => {
    const newTab: SqlEditorTab = {
      id: createId('sqltab'),
      title: view.name,
      sql: `${view.query.replace(/;\s*$/, '')};`,
    };
    setSqlTabs((prev) => [...prev, newTab]);
    setActiveSqlTabId(newTab.id);
    setActiveTab('sql');
    notify(`Opened view "${view.name}" in SQL Editor`, 'info');
  };

  const handleAddEnum = () => {
    const idx = project.schema.enums.length + 1;
    const en: SchemaEnum = {
      id: createId('enum'),
      name: `status_type_${idx}`,
      values: ['PENDING', 'ACTIVE', 'ARCHIVED'],
    };
    commitSchema((s) => ({ ...s, enums: [...s.enums, en] }));
    setSelectedTableId(null);
    setSelectedColumnId(null);
    setSelectedFkId(null);
    setSelectedViewId(null);
    setSelectedEnumId(en.id);
    setActiveTab('schema');
    notify(`Created enum "${en.name}"`, 'success');
  };

  const handleUpdateEnum = (enumId: string, updater: (en: SchemaEnum) => SchemaEnum) => {
    commitSchema((s) => {
      const prevEnum = s.enums.find((e) => e.id === enumId);
      const nextEnum = prevEnum ? updater(prevEnum) : null;
      if (!prevEnum || !nextEnum) return s;
      // Keep column enumName references synced if enum is renamed
      const tables =
        prevEnum.name !== nextEnum.name
          ? s.tables.map((t) => ({
              ...t,
              columns: t.columns.map((c) =>
                c.enumName === prevEnum.name ? { ...c, enumName: nextEnum.name } : c
              ),
            }))
          : s.tables;
      return {
        ...s,
        tables,
        enums: s.enums.map((e) => (e.id === enumId ? nextEnum : e)),
      };
    });
  };

  const handleDeleteEnum = (enumId: string) => {
    const target = project.schema.enums.find((e) => e.id === enumId);
    commitSchema((s) => ({
      ...s,
      enums: s.enums.filter((e) => e.id !== enumId),
      tables: s.tables.map((t) => ({
        ...t,
        columns: t.columns.map((c) =>
          target && c.enumName === target.name ? { ...c, enumName: undefined } : c
        ),
      })),
    }));
    if (selectedEnumId === enumId) setSelectedEnumId(null);
    notify(`Deleted enum "${target?.name || ''}"`, 'info');
  };

  const handleImportProjectFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!isValidProjectFile(parsed)) {
          notify('Invalid .dbbuilder.json project file', 'error');
          return;
        }
        setProjects((prev) => upsertProject(prev, parsed));
        switchToProject(parsed);
        addLog('success', `Loaded project "${parsed.name}".`);
        notify(`Loaded "${parsed.name}"`, 'success');
      } catch {
        notify('Could not parse JSON file', 'error');
      }
    };
    reader.readAsText(file);
  };

  const handleResetSample = () => {
    if (!rolePolicy.canRunDestructive) {
      notify('Reset requires the Admin role', 'warning');
      return;
    }
    setResetConfirmOpen(true);
  };

  const confirmResetSample = () => {
    setBackups((prev) => appendBackup(prev, createBackupRecord(project, 'pre-reset')));
    const fresh = createSampleProject();
    setProjects((prev) => upsertProject(prev, fresh));
    switchToProject(fresh);
    setResetConfirmOpen(false);
    addLog('warning', 'Reset workspace to Core Ledger sample project (pre-reset backup saved).');
    notify('Reset complete — pre-reset backup saved in Overview', 'info');
  };

  const handleSaveSnapshot = (label: string) => {
    const snap: SchemaSnapshot = {
      id: createId('snap'),
      label,
      createdAt: new Date().toISOString(),
      schema: deepClone(project.schema),
    };
    setProject((prev) => ({
      ...prev,
      snapshots: [snap, ...prev.snapshots],
      updatedAt: new Date().toISOString(),
    }));
    addLog('info', `Saved baseline snapshot "${label}".`);
  };

  const handleDeleteSnapshot = (id: string) => {
    setProject((prev) => ({
      ...prev,
      snapshots: prev.snapshots.filter((s) => s.id !== id),
    }));
    notify('Snapshot removed', 'info');
  };

  const handleRestoreSnapshot = (snap: SchemaSnapshot) => {
    setBackups((prev) => appendBackup(prev, createBackupRecord(project, 'pre-restore')));
    setPast((p) => [...p.slice(-29), project.schema]);
    setFuture([]);
    setProject((prev) => ({
      ...prev,
      schema: deepClone(snap.schema),
      updatedAt: new Date().toISOString(),
    }));
    addLog('warning', `Restored schema baseline "${snap.label}" (pre-restore backup saved).`);
    notify(`Restored "${snap.label}"`, 'success');
  };

  const handleCreateBackup = () => {
    const rec = createBackupRecord(project, 'manual');
    setBackups((prev) => appendBackup(prev, rec));
    addLog('success', `Created manual backup for "${project.name}" (passwords stripped).`);
    notify('Backup snapshot saved', 'success');
  };

  const handleRestoreBackup = (backup: ProjectBackupRecord) => {
    setBackups((prev) => appendBackup(prev, createBackupRecord(project, 'pre-restore')));
    const restored = deepClone(backup.snapshot);
    setProjects((prev) => upsertProject(prev, restored));
    switchToProject(restored);
    addLog('warning', `Restored backup "${backup.projectName}" from ${new Date(backup.createdAt).toLocaleString()}.`);
    notify(`Restored backup "${backup.projectName}"`, 'success');
  };

  const handleClearBackups = () => {
    setBackups([]);
    addLog('info', 'Cleared local recovery backups.');
    notify('Cleared recovery backups', 'info');
  };

  const handleChangeRole = (nextRole: WorkspaceRole) => {
    setWorkspaceRole(nextRole);
    saveWorkspaceRole(nextRole);
    addLog('info', `Switched workspace role policy to ${WORKSPACE_ROLE_POLICIES[nextRole].label}.`);
    notify(`Role policy: ${WORKSPACE_ROLE_POLICIES[nextRole].label}`, 'info');
  };

  const handleRecordQueryHistory = useCallback((entry: Omit<QueryHistoryEntry, 'id'>) => {
    const full: QueryHistoryEntry = { ...entry, id: createId('qh') };
    setProject((prev) => ({
      ...prev,
      queryHistory: [full, ...(prev.queryHistory ?? []).slice(0, 49)],
    }));
  }, [setProject]);

  const handleClearQueryHistory = useCallback(() => {
    setProject((prev) => ({ ...prev, queryHistory: [] }));
    notify('Query execution history cleared', 'info');
  }, [setProject, notify]);

  const handleDialectChange = (dialect: SqlDialect) => {
    setProject((prev) => ({ ...prev, dialect, updatedAt: new Date().toISOString() }));
    addLog('info', `Switched target SQL dialect to ${dialect.toUpperCase()}.`);
    notify(`Target dialect: ${dialect.toUpperCase()}`, 'info');
  };

  const handleUpdateRows = (nextRows: Record<string, RowRecord[]>) => {
    setProject((prev) => ({ ...prev, sampleRows: nextRows, updatedAt: new Date().toISOString() }));
  };

  const handleUpdateConnections = (nextConns: ConnectionProfile[]) => {
    setProject((prev) => ({ ...prev, connections: nextConns, updatedAt: new Date().toISOString() }));
  };

  const handleSaveQuery = (input: { title: string; sql: string; folder?: string }) => {
    const now = new Date().toISOString();
    const item: SavedQuery = {
      id: createId('sq'),
      title: input.title,
      sql: input.sql,
      folder: input.folder,
      createdAt: now,
      updatedAt: now,
    };
    setProject((prev) => ({
      ...prev,
      savedQueries: [item, ...(prev.savedQueries ?? [])],
      updatedAt: now,
    }));
    addLog('success', `Saved query "${input.title}" to library.`);
  };

  const handleDeleteSavedQuery = (id: string) => {
    setProject((prev) => ({
      ...prev,
      savedQueries: (prev.savedQueries ?? []).filter((q) => q.id !== id),
      updatedAt: new Date().toISOString(),
    }));
    notify('Deleted saved query', 'info');
  };

  const handleUpdateCopilotMessages = useCallback((next: AiCopilotMessage[]) => {
    setProject((prev) => ({
      ...prev,
      copilotMessages: next,
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const handleSwitchWorkspace = useCallback((tab: WorkspaceTab) => {
    setActiveTab(tab);
  }, []);

  const handleOpenSqlFromAi = useCallback(
    (title: string, sql: string) => {
      const id = createId('sqltab');
      setSqlTabs((prev) => [...prev, { id, title: title.slice(0, 28), sql }]);
      setActiveSqlTabId(id);
      setActiveTab('sql');
      notify(`Opened "${title}" in SQL Editor`, 'success');
    },
    [notify]
  );

  const handleApplyAiPatches = useCallback(
    (
      mode: AiWorkspaceMode,
      summary: string,
      operations: AiPatchOperation[],
      modelUsed: AiModelId,
      allowDestructive = false
    ) => {
      const result = applyAiPatches(
        project.schema,
        project.sampleRows,
        sqlTabs,
        operations,
        { allowDestructive }
      );

      if (result.destructiveBlocked.length > 0 && !allowDestructive) {
        if (result.applied.length > 0) {
          const histEntry: AiChangeHistoryEntry = {
            id: createId('aih'),
            timestamp: new Date().toISOString(),
            mode,
            summary: `${summary} (safe subset)`,
            model: modelUsed,
            appliedCount: result.applied.length,
            schemaBefore: deepClone(project.schema),
            sampleRowsBefore: deepClone(project.sampleRows),
          };
          setPast((p) => [...p.slice(-29), project.schema]);
          setFuture([]);
          setSqlTabs(result.nextSqlTabs);
          setProject((prev) => ({
            ...prev,
            schema: result.nextSchema,
            sampleRows: result.nextSampleRows,
            aiHistory: [histEntry, ...(prev.aiHistory ?? []).slice(0, 39)],
            updatedAt: new Date().toISOString(),
          }));
          addLog('success', `AI applied ${result.applied.length} safe change(s): ${result.applied.join('; ')}`);
        }
        setPendingDestructive({
          mode,
          summary,
          operations: result.destructiveBlocked,
          model: modelUsed,
          baseSchemaFingerprint: JSON.stringify(result.nextSchema),
        });
        notify('Destructive change paused for confirmation', 'warning');
        return;
      }

      if (result.applied.length === 0) {
        notify(result.skipped[0] || 'No changes were needed', 'info');
        return;
      }

      const autoSnap: SchemaSnapshot[] = allowDestructive
        ? [
            {
              id: createId('snap'),
              label: `Pre-AI: ${summary.slice(0, 32)}`,
              createdAt: new Date().toISOString(),
              schema: deepClone(project.schema),
            },
          ]
        : [];

      const histEntry: AiChangeHistoryEntry = {
        id: createId('aih'),
        timestamp: new Date().toISOString(),
        mode,
        summary,
        model: modelUsed,
        appliedCount: result.applied.length,
        schemaBefore: deepClone(project.schema),
        sampleRowsBefore: deepClone(project.sampleRows),
      };

      setPast((p) => [...p.slice(-29), project.schema]);
      setFuture([]);
      setSqlTabs(result.nextSqlTabs);
      setProject((prev) => ({
        ...prev,
        schema: result.nextSchema,
        sampleRows: result.nextSampleRows,
        snapshots: [...autoSnap, ...prev.snapshots],
        aiHistory: [histEntry, ...(prev.aiHistory ?? []).slice(0, 39)],
        updatedAt: new Date().toISOString(),
      }));

      addLog('success', `AI applied ${result.applied.length} change(s): ${result.applied.join('; ')}`);
      if (result.warnings.length > 0) {
        for (const w of result.warnings) {
          addLog('warning', w);
        }
        notify(`Applied ${result.applied.length} change(s) with ${result.warnings.length} reference warning(s)`, 'warning');
      } else {
        notify(`Applied ${result.applied.length} AI change(s)`, 'success');
      }
    },
    [project.schema, project.sampleRows, sqlTabs, addLog, notify]
  );

  const handleConfirmGenerated = useCallback(
    (mergeMode: 'merge' | 'replace', createSnapshot: boolean) => {
      if (!pendingGenerated) return;
      const merged = mergeGeneratedSchema(
        project.schema,
        project.sampleRows,
        pendingGenerated,
        mergeMode
      );

      const autoSnap: SchemaSnapshot[] = createSnapshot
        ? [
            {
              id: createId('snap'),
              label: `Before AI ${mergeMode === 'replace' ? 'Replace' : 'Merge'} (${pendingGenerated.projectTitle.slice(0, 22)})`,
              createdAt: new Date().toISOString(),
              schema: deepClone(project.schema),
            },
          ]
        : [];

      const histEntry: AiChangeHistoryEntry = {
        id: createId('aih'),
        timestamp: new Date().toISOString(),
        mode: 'generate',
        summary: `${mergeMode === 'replace' ? 'Replaced' : 'Merged'} "${pendingGenerated.projectTitle}" (${merged.addedTables} tbl, ${merged.addedForeignKeys} FK, ${merged.addedViews} view)`,
        model: aiModel,
        appliedCount: merged.addedTables + merged.addedForeignKeys + merged.addedViews,
        schemaBefore: deepClone(project.schema),
        sampleRowsBefore: deepClone(project.sampleRows),
      };

      setPast((p) => [...p.slice(-29), project.schema]);
      setFuture([]);
      if (merged.newSqlTabs.length > 0) {
        setSqlTabs((prev) => [...prev, ...merged.newSqlTabs]);
      }
      setProject((prev) => ({
        ...prev,
        name: mergeMode === 'replace' ? pendingGenerated.projectTitle || prev.name : prev.name,
        schema: merged.nextSchema,
        sampleRows: merged.nextSampleRows,
        snapshots: [...autoSnap, ...prev.snapshots],
        aiHistory: [histEntry, ...(prev.aiHistory ?? []).slice(0, 39)],
        updatedAt: new Date().toISOString(),
      }));
      setSelectedTableId(merged.nextSchema.tables[0]?.id || null);
      setSelectedColumnId(null);
      setSelectedFkId(null);
      setPendingGenerated(null);
      setActiveTab('schema');
      addLog(
        'success',
        `AI ${mergeMode === 'replace' ? 'replaced' : 'merged'} schema "${pendingGenerated.projectTitle}" (${merged.addedTables} tables, ${merged.addedForeignKeys} foreign keys, ${merged.addedViews} views).`
      );
      notify(
        `${mergeMode === 'replace' ? 'Loaded' : 'Merged'} ${merged.addedTables} tables onto canvas`,
        'success'
      );
    },
    [pendingGenerated, project.schema, project.sampleRows, aiModel, addLog, notify]
  );

  const handleRevertAiHistory = useCallback(
    (entryId: string) => {
      const target = (project.aiHistory ?? []).find((h) => h.id === entryId);
      if (!target || target.reverted) return;
      setPast((p) => [...p.slice(-29), project.schema]);
      setFuture([]);
      setProject((prev) => ({
        ...prev,
        schema: deepClone(target.schemaBefore),
        sampleRows: deepClone(target.sampleRowsBefore),
        aiHistory: (prev.aiHistory ?? []).map((h) =>
          h.id === entryId ? { ...h, reverted: true } : h
        ),
        updatedAt: new Date().toISOString(),
      }));
      addLog('warning', `Reverted AI edit: "${target.summary}".`);
      notify('Reverted AI change', 'info');
    },
    [project.aiHistory, project.schema, addLog, notify]
  );

  const commandItems = useMemo(
    () =>
      buildCommandItems({
        schema: project.schema,
        savedQueries: project.savedQueries ?? [],
        projects,
        activeProjectId: project.id,
        canUndo: past.length > 0,
        canRedo: future.length > 0,
      }),
    [project.schema, project.savedQueries, project.id, projects, past.length, future.length]
  );

  const handleExecuteCommand = (item: CommandPaletteItem) => {
    const [kind, a, b] = item.id.split(':');
    if (kind === 'act') {
      if (a === 'projects') setProjectSwitcherOpen(true);
      else if (a === 'new-table') handleAddTable();
      else if (a === 'new-view') handleAddView();
      else if (a === 'new-enum') handleAddEnum();
      else if (a === 'seed') {
        setActiveTab('grid');
        setSeedOpenRequest((n) => n + 1);
      } else if (a === 'index-wizard') {
        setIndexWizardTableId(selectedTableId);
        setIndexWizardOpen(true);
      } else if (a === 'export-erd') {
        setErdExportOpen(true);
      } else if (a === 'crash-test') {
        setAiModeRequest({ mode: 'crash-test', nonce: Date.now() });
        setActiveTab('ai');
      } else if (a === 'perf-audit') {
        setAiModeRequest({ mode: 'perf-audit', nonce: Date.now() });
        setActiveTab('ai');
      } else if (a === 'copilot') handleTogglePanel('aiCopilot');
      else if (a === 'toggle-left') handleTogglePanel('leftSidebar');
      else if (a === 'toggle-bottom') handleTogglePanel('bottomDrawer');
      else if (a === 'toggle-right') handleTogglePanel('rightInspector');
      else if (a === 'toggle-zen') handleToggleZenMode();
      else if (a === 'import-sql') setReverseModalOpen(true);
      else if (a === 'ddl') {
        setDrawerTab('ddl');
        handleSetPanel('bottomDrawer', true);
      } else if (a === 'backup') handleCreateBackup();
      else if (a === 'toggle-theme') setStudioTheme((t) => (t === 'dark' ? 'light' : 'dark'));
      else if (a === 'save-file') handleSaveProjectFile();
      else if (a === 'undo') handleUndo();
      else if (a === 'redo') handleRedo();
    } else if (kind === 'ws') {
      handleSwitchWorkspace(a as WorkspaceTab);
    } else if (kind === 'tbl') {
      setSelectedTableId(a);
      setSelectedColumnId(null);
      setSelectedFkId(null);
      setSelectedViewId(null);
      setSelectedEnumId(null);
      setActiveTab('schema');
    } else if (kind === 'col') {
      setSelectedTableId(a);
      setSelectedColumnId(b);
      setSelectedFkId(null);
      setSelectedViewId(null);
      setSelectedEnumId(null);
      setActiveTab('schema');
    } else if (kind === 'view') {
      setSelectedViewId(a);
      setSelectedEnumId(null);
      setSelectedTableId(null);
      setSelectedColumnId(null);
      setSelectedFkId(null);
      setActiveTab('schema');
    } else if (kind === 'enum') {
      setSelectedEnumId(a);
      setSelectedViewId(null);
      setSelectedTableId(null);
      setSelectedColumnId(null);
      setSelectedFkId(null);
      setActiveTab('schema');
    } else if (kind === 'query') {
      const q = (project.savedQueries ?? []).find((sq) => sq.id === a);
      if (q) {
        const newTab: SqlEditorTab = { id: createId('sqltab'), title: q.title, sql: q.sql };
        setSqlTabs((prev) => [...prev, newTab]);
        setActiveSqlTabId(newTab.id);
        setActiveTab('sql');
        notify(`Opened "${q.title}"`, 'info');
      }
    } else if (kind === 'proj') {
      handleSelectProject(a);
    }
  };

  return (
    <div
      data-studio-theme={studioTheme}
      className="h-screen w-screen flex flex-col overflow-hidden bg-[#0B0E14] text-[#E6EAF2]"
    >
      {/* Top IDE Toolbar */}
      <TopToolbar
        projectName={project.name}
        onProjectNameChange={(name) =>
          setProject((p) => ({ ...p, name, updatedAt: new Date().toISOString() }))
        }
        dialect={project.dialect}
        onDialectChange={handleDialectChange}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSaveProject={handleSaveProjectFile}
        onImportProjectFile={handleImportProjectFile}
        onResetSample={handleResetSample}
        onOpenReverseEngineer={() => setReverseModalOpen(true)}
        onGenerateSql={() => {
          setDrawerTab('ddl');
          handleSetPanel('bottomDrawer', true);
          notify(`Compiled ${project.dialect.toUpperCase()} DDL`, 'success');
        }}
        onOpenExport={() => handleSwitchWorkspace('export')}
        onRunPreview={() => {
          handleSwitchWorkspace('sql');
        }}
        copilotOpen={copilotOpen}
        onToggleCopilot={() => handleTogglePanel('aiCopilot')}
        projectCount={projects.length}
        onOpenProjectSwitcher={() => setProjectSwitcherOpen(true)}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        studioTheme={studioTheme}
        onToggleTheme={() => setStudioTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onToggleMobileSidebar={() => setMobileSidebarOpen((o) => !o)}
        workspaceRole={workspaceRole}
        onOpenGovernance={() => handleSwitchWorkspace('overview')}
        canRunDestructive={rolePolicy.canRunDestructive}
        leftSidebarOpen={leftSidebarOpen}
        rightInspectorOpen={rightInspectorOpen}
        bottomDrawerOpen={bottomDrawerOpen}
        zenMode={zenMode}
        onToggleLeftSidebar={() => handleTogglePanel('leftSidebar')}
        onToggleRightInspector={() => handleTogglePanel('rightInspector')}
        onToggleBottomDrawer={() => handleTogglePanel('bottomDrawer')}
        onToggleZenMode={handleToggleZenMode}
      />

      {/* Middle IDE Area */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        <LeftSidebar
          activeTab={activeTab}
          onTabChange={handleSwitchWorkspace}
          schema={project.schema}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          desktopOpen={leftSidebarOpen}
          onCollapseDesktop={() => handleSetPanel('leftSidebar', false)}
          selectedTableId={selectedTableId}
          selectedColumnId={selectedColumnId}
          selectedViewId={selectedViewId}
          selectedEnumId={selectedEnumId}
          onSelectTable={(id) => {
            setSelectedTableId(id);
            setSelectedColumnId(null);
            setSelectedFkId(null);
            setSelectedViewId(null);
            setSelectedEnumId(null);
            setActiveTab('schema');
          }}
          onSelectColumn={(tableId, columnId) => {
            setSelectedTableId(tableId);
            setSelectedColumnId(columnId);
            setSelectedFkId(null);
            setSelectedViewId(null);
            setSelectedEnumId(null);
            setActiveTab('schema');
          }}
          onSelectView={(viewId) => {
            setSelectedViewId(viewId);
            setSelectedEnumId(null);
            setSelectedTableId(null);
            setSelectedColumnId(null);
            setSelectedFkId(null);
            setActiveTab('schema');
          }}
          onSelectEnum={(enumId) => {
            setSelectedEnumId(enumId);
            setSelectedViewId(null);
            setSelectedTableId(null);
            setSelectedColumnId(null);
            setSelectedFkId(null);
            setActiveTab('schema');
          }}
          onAddTable={handleAddTable}
          onAddView={handleAddView}
          onAddEnum={handleAddEnum}
          issueCount={issues.length}
          hasDiffChanges={hasDiffChanges}
        />

        <main className="flex-1 flex min-w-0 min-h-0 overflow-hidden">
          {activeTab === 'overview' && (
            <OverviewDashboardView
              project={project}
              logs={logs}
              backups={backups}
              workspaceRole={workspaceRole}
              onChangeRole={handleChangeRole}
              onCreateBackup={handleCreateBackup}
              onRestoreBackup={handleRestoreBackup}
              onClearBackups={handleClearBackups}
              onOpenWorkspace={handleSwitchWorkspace}
              onOpenPerfAudit={() => {
                setAiModeRequest({ mode: 'perf-audit', nonce: Date.now() });
                setActiveTab('ai');
              }}
              onOpenCrashTest={() => {
                setAiModeRequest({ mode: 'crash-test', nonce: Date.now() });
                setActiveTab('ai');
              }}
              onOpenSeedGenerator={() => {
                setActiveTab('grid');
                setSeedOpenRequest((n) => n + 1);
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'schema' && (
            <>
              <ErdCanvas
                schema={project.schema}
                projectName={project.name}
                selectedTableId={selectedTableId}
                selectedColumnId={selectedColumnId}
                selectedFkId={selectedFkId}
                onSelectTable={(id) => {
                  setSelectedTableId(id);
                  setSelectedColumnId(null);
                  setSelectedFkId(null);
                  setSelectedViewId(null);
                  setSelectedEnumId(null);
                }}
                onSelectColumn={(tblId, colId) => {
                  setSelectedTableId(tblId);
                  setSelectedColumnId(colId);
                  setSelectedFkId(null);
                  setSelectedViewId(null);
                  setSelectedEnumId(null);
                }}
                onSelectFk={(fkId) => {
                  setSelectedFkId(fkId);
                  setSelectedTableId(null);
                  setSelectedColumnId(null);
                  setSelectedViewId(null);
                  setSelectedEnumId(null);
                }}
                onMoveTable={handleMoveTable}
                onCommitMove={handleCommitMove}
                onAddTable={handleAddTable}
                onDuplicateTable={handleDuplicateTable}
                onDeleteTable={handleDeleteTable}
                onAutoArrange={handleAutoArrange}
                onCreateForeignKey={handleCreateForeignKey}
                onAddGroup={handleAddGroup}
                onUpdateGroup={handleUpdateGroup}
                onMoveGroupWithTables={handleMoveGroupWithTables}
                onDeleteGroup={handleDeleteGroup}
                onOpenExportModal={() => setErdExportOpen(true)}
                onOpenIndexWizard={(tblId) => {
                  setIndexWizardTableId(tblId);
                  setIndexWizardOpen(true);
                }}
                onNotify={notify}
              />

              <div
                aria-hidden={!rightInspectorOpen}
                className={`hidden md:flex shrink-0 h-full overflow-hidden transition-[width,opacity,visibility] duration-200 ease-out ${
                  rightInspectorOpen
                    ? 'w-[300px] opacity-100 visible'
                    : 'w-0 opacity-0 pointer-events-none invisible'
                }`}
              >
                <div className="w-[300px] h-full flex">
                  <RightInspector
                    schema={project.schema}
                    selectedTableId={selectedTableId}
                    selectedColumnId={selectedColumnId}
                    selectedFkId={selectedFkId}
                    selectedViewId={selectedViewId}
                    selectedEnumId={selectedEnumId}
                    onSelectColumn={(tblId, colId) => {
                      setSelectedTableId(tblId);
                      setSelectedColumnId(colId);
                      setSelectedFkId(null);
                      setSelectedViewId(null);
                      setSelectedEnumId(null);
                    }}
                    onUpdateTable={handleUpdateTable}
                    onDuplicateTable={handleDuplicateTable}
                    onDeleteTable={handleDeleteTable}
                    onUpdateFk={handleUpdateFk}
                    onDeleteFk={handleDeleteFk}
                    onCreateForeignKey={handleCreateForeignKey}
                    onUpdateView={handleUpdateView}
                    onDeleteView={handleDeleteView}
                    onRunViewSql={handleRunViewSql}
                    onUpdateEnum={handleUpdateEnum}
                    onDeleteEnum={handleDeleteEnum}
                    onAddTable={handleAddTable}
                    onOpenIndexWizard={(tblId) => {
                      setIndexWizardTableId(tblId);
                      setIndexWizardOpen(true);
                    }}
                    onClose={() => handleSetPanel('rightInspector', false)}
                  />
                </div>
              </div>
            </>
          )}

          {activeTab === 'connections' && (
            <ConnectionsView
              connections={project.connections}
              onChangeConnections={handleUpdateConnections}
              onNotify={notify}
              onLog={addLog}
              canManageConnections={rolePolicy.canManageConnections}
            />
          )}

          {activeTab === 'sql' && (
            <SqlEditorView
              schema={project.schema}
              connections={project.connections}
              sampleRows={project.sampleRows}
              onUpdateRows={handleUpdateRows}
              tabs={sqlTabs}
              onUpdateTabs={setSqlTabs}
              activeTabId={activeSqlTabId}
              onActiveTabChange={setActiveSqlTabId}
              savedQueries={project.savedQueries ?? []}
              onSaveQuery={handleSaveQuery}
              onDeleteSavedQuery={handleDeleteSavedQuery}
              queryHistory={project.queryHistory ?? []}
              onRecordQueryHistory={handleRecordQueryHistory}
              onClearQueryHistory={handleClearQueryHistory}
              canRunWriteSql={rolePolicy.canRunWriteSql}
              canRunDestructive={rolePolicy.canRunDestructive}
              onLog={addLog}
              onNotify={notify}
            />
          )}

          {activeTab === 'grid' && (
            <DataGridView
              schema={project.schema}
              dialect={project.dialect}
              sampleRows={project.sampleRows}
              onUpdateRows={handleUpdateRows}
              onNotify={notify}
              onLog={addLog}
              seedOpenRequest={seedOpenRequest}
              canEditRows={rolePolicy.canEditRows}
            />
          )}

          {activeTab === 'diff' && (
            <DiffMigrationsView
              schema={project.schema}
              dialect={project.dialect}
              snapshots={project.snapshots}
              onSaveSnapshot={handleSaveSnapshot}
              onDeleteSnapshot={handleDeleteSnapshot}
              onRestoreSnapshot={handleRestoreSnapshot}
              canEditSchema={rolePolicy.canEditSchema}
              onNotify={notify}
            />
          )}

          {activeTab === 'export' && (
            <ExportHubView
              project={project}
              onDialectChange={handleDialectChange}
              onNotify={notify}
            />
          )}

          {activeTab === 'training' && (
            <TrainingManualView
              onOpenWorkspace={handleSwitchWorkspace}
              onTrySql={handleOpenSqlFromAi}
              onNotify={notify}
            />
          )}

          {activeTab === 'ai' && (
            <AiArchitectView
              schema={project.schema}
              sampleRows={project.sampleRows}
              dialect={project.dialect}
              aiConfigured={aiConfigured}
              model={aiModel}
              onModelChange={setAiModel}
              thinkingLevel={aiThinkingLevel}
              onThinkingLevelChange={setAiThinkingLevel}
              history={project.aiHistory ?? []}
              onPreviewGenerated={(payload) => setPendingGenerated(payload)}
              onApplyPatches={(m, s, ops, mdl) => handleApplyAiPatches(m, s, ops, mdl, false)}
              onOpenSqlInEditor={handleOpenSqlFromAi}
              onRevertHistory={handleRevertAiHistory}
              onNotify={notify}
              onLog={addLog}
              queries={[
                ...sqlTabs.map((t) => ({ title: t.title, sql: t.sql })),
                ...(project.savedQueries ?? []).map((q) => ({ title: q.title, sql: q.sql })),
              ]}
              modeRequest={aiModeRequest}
            />
          )}
        </main>

        {/* Subtle Edge-Reveal Tabs for Hidden Panels */}
        {!leftSidebarOpen && (
          <button
            type="button"
            onClick={() => handleSetPanel('leftSidebar', true)}
            aria-label="Show Left Sidebar"
            title="Show Left Sidebar (Ctrl+B)"
            className="hidden lg:flex items-center justify-center absolute left-0 top-1/2 -translate-y-1/2 z-30 h-14 w-4 rounded-r-md bg-[#11151E]/90 hover:bg-[#1D2432] border border-l-0 border-[#252C3D] text-[#94A0B8] hover:text-[#60A5FA] shadow-md transition-colors cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        )}

        {activeTab === 'schema' && !rightInspectorOpen && (
          <button
            type="button"
            onClick={() => handleSetPanel('rightInspector', true)}
            aria-label="Show Right Inspector"
            title="Show Right Inspector (Ctrl+Alt+B)"
            className="hidden md:flex items-center justify-center absolute right-0 top-1/2 -translate-y-1/2 z-30 h-14 w-4 rounded-l-md bg-[#11151E]/90 hover:bg-[#1D2432] border border-r-0 border-[#252C3D] text-[#94A0B8] hover:text-[#60A5FA] shadow-md transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
        )}

        {(!bottomDrawerOpen || zenMode) && (
          <div className="flex items-center gap-1.5 absolute bottom-0 left-1/2 -translate-x-1/2 z-30">
            {!bottomDrawerOpen && (
              <button
                type="button"
                onClick={() => handleSetPanel('bottomDrawer', true)}
                aria-label="Show Bottom Drawer"
                title="Show Bottom Drawer (Ctrl+J)"
                className="flex items-center gap-1.5 h-5 px-3 rounded-t-md bg-[#11151E]/95 hover:bg-[#1D2432] border border-b-0 border-[#252C3D] text-[10px] font-medium text-[#94A0B8] hover:text-[#60A5FA] shadow-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <ChevronUp className="w-3 h-3" />
                <span>SQL · Console · Validation</span>
              </button>
            )}
            {zenMode && (
              <button
                type="button"
                onClick={handleToggleZenMode}
                aria-label="Exit Focus / Zen Mode"
                title="Restore previous panel layout (Ctrl+Shift+Z)"
                className="flex items-center gap-1.5 h-5 px-2.5 rounded-t-md bg-[#11151E]/95 hover:bg-[#1D2432] border border-b-0 border-[#3B82F6]/60 text-[10px] font-medium text-[#E6EAF2] shadow-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Minimize2 className="w-3 h-3 text-[#60A5FA]" />
                <span>Exit Zen Mode</span>
                <span className="font-mono text-[9.5px] text-[#94A0B8]">Ctrl+Shift+Z</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Bottom Collapsible Drawer */}
      <BottomDrawer
        open={bottomDrawerOpen}
        onToggle={() => handleTogglePanel('bottomDrawer')}
        activeTab={drawerTab}
        onTabChange={setDrawerTab}
        ddl={ddl}
        dialect={project.dialect}
        includeSeeds={includeSeeds}
        onToggleIncludeSeeds={() => setIncludeSeeds((s) => !s)}
        onCopyDdl={async () => {
          const ok = await copyToClipboard(ddl);
          notify(ok ? 'SQL DDL copied to clipboard' : 'Copy failed', ok ? 'success' : 'error');
        }}
        onDownloadDdl={() => {
          const safeName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'schema';
          downloadTextFile(`${safeName}_${project.dialect}.sql`, ddl);
          notify(`Downloaded ${safeName}_${project.dialect}.sql`, 'success');
        }}
        logs={logs}
        onClearLogs={() => setLogs([])}
        issues={issues}
        onJumpToTable={(tableId) => {
          setSelectedTableId(tableId);
          setSelectedFkId(null);
          setActiveTab('schema');
        }}
      />

      {/* Reverse Engineer SQL Modal */}
      <ReverseEngineerModal
        open={reverseModalOpen}
        onClose={() => setReverseModalOpen(false)}
        onImport={handleImportSql}
      />

      {/* AI Generated Schema Preview / Merge Modal */}
      <AiGeneratedPreviewModal
        open={Boolean(pendingGenerated)}
        payload={pendingGenerated}
        existingTableCount={project.schema.tables.length}
        onClose={() => setPendingGenerated(null)}
        onConfirm={handleConfirmGenerated}
      />

      {/* Destructive AI Patch Confirmation Modal */}
      <AiDestructiveConfirmModal
        open={Boolean(pendingDestructive)}
        title={pendingDestructive?.summary || 'Confirm destructive AI changes'}
        operations={pendingDestructive?.operations || []}
        staleWarning={
          pendingDestructive &&
          JSON.stringify(project.schema) !== pendingDestructive.baseSchemaFingerprint
            ? 'The active schema changed while this dialog was open. Confirming will re-validate and apply these changes against the latest schema.'
            : undefined
        }
        onCancel={() => setPendingDestructive(null)}
        onConfirm={() => {
          if (!pendingDestructive) return;
          const pending = pendingDestructive;
          setPendingDestructive(null);
          handleApplyAiPatches(
            pending.mode,
            pending.summary,
            pending.operations,
            pending.model,
            true
          );
        }}
      />

      {/* Slide-over AI Copilot Drawer */}
      <AiCopilotDrawer
        open={copilotOpen}
        onClose={() => handleSetPanel('aiCopilot', false)}
        schema={project.schema}
        sampleRows={project.sampleRows}
        dialect={project.dialect}
        selectedTableName={project.schema.tables.find((t) => t.id === selectedTableId)?.name}
        model={aiModel}
        onModelChange={setAiModel}
        thinkingLevel={aiThinkingLevel}
        messages={project.copilotMessages ?? []}
        onChangeMessages={handleUpdateCopilotMessages}
        onApplyPatches={(m, s, ops, mdl) => handleApplyAiPatches(m, s, ops, mdl, false)}
        onOpenSqlInEditor={handleOpenSqlFromAi}
        onNotify={notify}
      />

      {/* Project Switcher & Starter Templates Modal */}
      <ProjectSwitcherModal
        open={projectSwitcherOpen}
        projects={projects}
        activeProjectId={project.id}
        onClose={() => setProjectSwitcherOpen(false)}
        onSelectProject={handleSelectProject}
        onCreateFromTemplate={handleCreateFromTemplate}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
      />

      {/* Keyboard-first Command Palette (Ctrl+K) */}
      <CommandPaletteModal
        open={paletteOpen}
        items={commandItems}
        onClose={() => setPaletteOpen(false)}
        onExecute={handleExecuteCommand}
      />

      {/* Composite Index Creation Wizard */}
      <CompositeIndexWizardModal
        isOpen={indexWizardOpen}
        onClose={() => setIndexWizardOpen(false)}
        schema={project.schema}
        dialect={project.dialect}
        initialTableId={indexWizardTableId ?? selectedTableId}
        onCreateIndex={(tableId: string, index: SchemaIndex) => {
          const target = project.schema.tables.find((t) => t.id === tableId);
          handleUpdateTable(tableId, (t) => ({
            ...t,
            indexes: [...t.indexes, index],
          }));
          setSelectedTableId(tableId);
          addLog(
            'success',
            `Created composite index "${index.name}" on ${target?.name ?? tableId} (${index.columns.join(', ')}).`
          );
          notify(`Created index "${index.name}"`, 'success');
        }}
      />

      {/* High-Resolution PNG & SVG ERD Export Modal */}
      <ErdExportModal
        isOpen={erdExportOpen}
        onClose={() => setErdExportOpen(false)}
        schema={project.schema}
        projectName={project.name}
        onNotify={notify}
      />

      {/* Reset sample project confirmation modal */}
      {resetConfirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm workspace reset"
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full rounded-xl bg-[#11151E] border border-[#F59E0B]/40 shadow-2xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#E6EAF2]">
              Reset to sample Core Ledger project?
            </h2>
            <p className="text-xs text-[#94A0B8] leading-relaxed">
              This will replace the Core Ledger workspace with the default sample schema and rows. A password-free pre-reset backup will be saved automatically in Overview → Automatic Backups &amp; Recovery.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setResetConfirmOpen(false)}
                className="px-3 py-1.5 rounded text-xs font-medium text-[#C5CEE0] bg-[#161B26] border border-[#252C3D] hover:bg-[#1D2432] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmResetSample}
                className="px-3 py-1.5 rounded text-xs font-semibold text-white bg-[#EF4444] hover:bg-[#DC2626] cursor-pointer"
              >
                Save Backup &amp; Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toasts */}
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
