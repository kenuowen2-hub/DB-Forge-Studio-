import React, { useRef, useState } from 'react';
import {
  Database,
  Undo2,
  Redo2,
  Save,
  FolderOpen,
  Code2,
  Download,
  Play,
  RotateCcw,
  FileCode2,
  Sparkles,
  ChevronDown,
  Search,
  Menu,
  Sun,
  Moon,
  Shield,
  PanelLeft,
  PanelBottom,
  PanelRight,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { DIALECT_OPTIONS, type SqlDialect } from '../types/schema';
import { WORKSPACE_ROLE_POLICIES, type WorkspaceRole } from '../utils/rolePolicy';

interface TopToolbarProps {
  projectName: string;
  onProjectNameChange: (name: string) => void;
  dialect: SqlDialect;
  onDialectChange: (dialect: SqlDialect) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSaveProject: () => void;
  onImportProjectFile: (file: File) => void;
  onResetSample: () => void;
  onOpenReverseEngineer: () => void;
  onGenerateSql: () => void;
  onOpenExport: () => void;
  onRunPreview: () => void;
  copilotOpen: boolean;
  onToggleCopilot: () => void;
  projectCount: number;
  onOpenProjectSwitcher: () => void;
  onOpenCommandPalette: () => void;
  studioTheme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onToggleMobileSidebar?: () => void;
  workspaceRole?: WorkspaceRole;
  onOpenGovernance?: () => void;
  canRunDestructive?: boolean;
  leftSidebarOpen?: boolean;
  rightInspectorOpen?: boolean;
  bottomDrawerOpen?: boolean;
  zenMode?: boolean;
  onToggleLeftSidebar?: () => void;
  onToggleRightInspector?: () => void;
  onToggleBottomDrawer?: () => void;
  onToggleZenMode?: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  projectName,
  onProjectNameChange,
  dialect,
  onDialectChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSaveProject,
  onImportProjectFile,
  onResetSample,
  onOpenReverseEngineer,
  onGenerateSql,
  onOpenExport,
  onRunPreview,
  copilotOpen,
  onToggleCopilot,
  projectCount,
  onOpenProjectSwitcher,
  onOpenCommandPalette,
  studioTheme = 'dark',
  onToggleTheme,
  onToggleMobileSidebar,
  workspaceRole = 'admin',
  onOpenGovernance,
  canRunDestructive = true,
  leftSidebarOpen = true,
  rightInspectorOpen = true,
  bottomDrawerOpen = true,
  zenMode = false,
  onToggleLeftSidebar,
  onToggleRightInspector,
  onToggleBottomDrawer,
  onToggleZenMode,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editingName, setEditingName] = useState(false);

  return (
    <header className="h-12 shrink-0 bg-[#11151E] border-b border-[#252C3D] px-2.5 flex items-center justify-between gap-2 select-none overflow-x-auto">
      {/* Left: Mobile Menu + Brand + Active Project Name + Dialect */}
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        {onToggleMobileSidebar && (
          <button
            type="button"
            onClick={onToggleMobileSidebar}
            aria-label="Toggle navigation menu"
            className="lg:hidden p-1.5 rounded bg-[#161B26] border border-[#252C3D] text-[#C5CEE0] hover:text-[#E6EAF2] cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
        )}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="w-7 h-7 rounded-md bg-[#3B82F6]/15 border border-[#3B82F6]/30 flex items-center justify-center">
            <Database className="w-4 h-4 text-[#60A5FA]" />
          </div>
          <span className="hidden sm:inline text-[13px] font-semibold tracking-tight text-[#E6EAF2] whitespace-nowrap">
            DBForge Studio
          </span>
        </div>

        <span className="h-4 w-px bg-[#252C3D] shrink-0" aria-hidden="true" />

        {editingName ? (
          <input
            type="text"
            aria-label="Project name"
            autoFocus
            value={projectName}
            onChange={(e) => onProjectNameChange(e.target.value)}
            onBlur={() => setEditingName(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') setEditingName(false);
            }}
            className="bg-[#161B26] border border-[#3B82F6] text-[#E6EAF2] text-xs font-medium px-2 py-1 rounded outline-none w-36"
          />
        ) : (
          <button
            type="button"
            onClick={onOpenProjectSwitcher}
            onDoubleClick={() => setEditingName(true)}
            title={`Switch project or create from template (${projectCount} saved) · Double-click to rename`}
            className="flex items-center gap-1 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] px-2 py-1 rounded bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6]/60 transition-colors max-w-[170px] whitespace-nowrap"
          >
            <span className="truncate">{projectName}</span>
            <ChevronDown className="w-3 h-3 text-[#68758E] shrink-0" />
          </button>
        )}

        <span className="h-4 w-px bg-[#252C3D] shrink-0" aria-hidden="true" />

        <label className="flex items-center gap-1 text-[11px] text-[#94A0B8] shrink-0">
          <span className="hidden 2xl:inline whitespace-nowrap">Dialect</span>
          <select
            aria-label="Database dialect"
            value={dialect}
            onChange={(e) => onDialectChange(e.target.value as SqlDialect)}
            className="bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] text-[#E6EAF2] text-xs font-mono font-medium rounded px-1.5 py-1 outline-none focus-visible:ring-1 focus-visible:ring-[#3B82F6] cursor-pointer max-w-[125px] sm:max-w-none"
          >
            {DIALECT_OPTIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Right: Layout Toggles, Command Palette, Undo/Redo, Save/Load, Import SQL, Actions */}
      <div className="flex items-center gap-1 shrink-0">
        {(onToggleLeftSidebar || onToggleBottomDrawer || onToggleRightInspector || onToggleZenMode) && (
          <div
            role="group"
            aria-label="Panel layout controls"
            className="hidden lg:flex items-center bg-[#161B26] border border-[#252C3D] rounded p-0.5 gap-0.5 mr-0.5"
          >
            {onToggleLeftSidebar && (
              <button
                type="button"
                onClick={onToggleLeftSidebar}
                aria-label={leftSidebarOpen ? 'Hide Left Sidebar' : 'Show Left Sidebar'}
                aria-pressed={leftSidebarOpen}
                title={
                  leftSidebarOpen
                    ? 'Hide Left Sidebar (Ctrl+B)'
                    : 'Show Left Sidebar (Ctrl+B)'
                }
                className={`p-1 rounded transition-colors cursor-pointer ${
                  leftSidebarOpen
                    ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                    : 'text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432]'
                }`}
              >
                <PanelLeft className="w-3.5 h-3.5" />
              </button>
            )}
            {onToggleBottomDrawer && (
              <button
                type="button"
                onClick={onToggleBottomDrawer}
                aria-label={bottomDrawerOpen ? 'Hide Bottom Drawer' : 'Show Bottom Drawer'}
                aria-pressed={bottomDrawerOpen}
                title={
                  bottomDrawerOpen
                    ? 'Hide Bottom Drawer (Ctrl+J)'
                    : 'Show Bottom Drawer (Ctrl+J)'
                }
                className={`p-1 rounded transition-colors cursor-pointer ${
                  bottomDrawerOpen
                    ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                    : 'text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432]'
                }`}
              >
                <PanelBottom className="w-3.5 h-3.5" />
              </button>
            )}
            {onToggleRightInspector && (
              <button
                type="button"
                onClick={onToggleRightInspector}
                aria-label={rightInspectorOpen ? 'Hide Right Inspector' : 'Show Right Inspector'}
                aria-pressed={rightInspectorOpen}
                title={
                  rightInspectorOpen
                    ? 'Hide Right Inspector (Ctrl+Alt+B)'
                    : 'Show Right Inspector (Ctrl+Alt+B)'
                }
                className={`p-1 rounded transition-colors cursor-pointer ${
                  rightInspectorOpen
                    ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                    : 'text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432]'
                }`}
              >
                <PanelRight className="w-3.5 h-3.5" />
              </button>
            )}
            {onToggleZenMode && (
              <>
                <span className="w-px h-3.5 bg-[#252C3D] mx-0.5" aria-hidden="true" />
                <button
                  type="button"
                  onClick={onToggleZenMode}
                  aria-label={zenMode ? 'Exit Focus / Zen Mode' : 'Enter Focus / Zen Mode'}
                  aria-pressed={zenMode}
                  title={
                    zenMode
                      ? 'Exit Focus / Zen Mode (Ctrl+Shift+Z)'
                      : 'Focus / Zen Mode — Hide all panels (Ctrl+Shift+Z)'
                  }
                  className={`p-1 rounded transition-colors cursor-pointer ${
                    zenMode
                      ? 'bg-[#3B82F6]/25 text-[#60A5FA]'
                      : 'text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432]'
                  }`}
                >
                  {zenMode ? (
                    <Minimize2 className="w-3.5 h-3.5" />
                  ) : (
                    <Maximize2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open Command Palette"
          title="Command Palette (Ctrl+K)"
          className="hidden xl:flex items-center gap-1 px-1.5 py-1.5 text-[11px] text-[#94A0B8] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6]/50 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Search className="w-3.5 h-3.5 text-[#68758E]" />
          <span className="hidden 2xl:inline font-mono text-[10px]">Ctrl+K</span>
        </button>

        <div className="flex items-center bg-[#161B26] border border-[#252C3D] rounded">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (Ctrl+Z)"
            className="p-1.5 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] disabled:opacity-35 disabled:hover:bg-transparent rounded-l transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <span className="w-px h-4 bg-[#252C3D]" aria-hidden="true" />
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (Ctrl+Y)"
            className="p-1.5 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] disabled:opacity-35 disabled:hover:bg-transparent rounded-r transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={onSaveProject}
          aria-label="Save project"
          title="Export .dbbuilder.json project file"
          className="flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Save</span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.dbbuilder.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onImportProjectFile(file);
              e.target.value = '';
            }
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Load project"
          title="Load .dbbuilder.json project file"
          className="flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Load</span>
        </button>

        <button
          type="button"
          onClick={onResetSample}
          disabled={!canRunDestructive}
          aria-label="Reset sample project"
          title={
            canRunDestructive
              ? 'Reset to sample Core Ledger project (confirmation required)'
              : 'Reset requires Admin role'
          }
          className="p-1.5 text-[#94A0B8] hover:text-[#E6EAF2] disabled:opacity-35 bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        {onOpenGovernance && (
          <button
            type="button"
            onClick={onOpenGovernance}
            title={`Active role: ${WORKSPACE_ROLE_POLICIES[workspaceRole].label}. Click to open Overview & Role Governance.`}
            className={`hidden md:flex items-center gap-1 px-2 py-1.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              workspaceRole === 'admin'
                ? 'bg-[#161B26] border-[#252C3D] text-[#94A0B8] hover:text-[#E6EAF2]'
                : 'bg-[#F59E0B]/15 border-[#F59E0B]/40 text-[#FCD34D]'
            }`}
          >
            <Shield className="w-3 h-3" />
            <span>{WORKSPACE_ROLE_POLICIES[workspaceRole].label.split(' ')[0]}</span>
          </button>
        )}

        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={studioTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={studioTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="p-1.5 text-[#94A0B8] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors shrink-0 cursor-pointer"
          >
            {studioTheme === 'dark' ? (
              <Sun className="w-3.5 h-3.5 text-[#F59E0B]" />
            ) : (
              <Moon className="w-3.5 h-3.5 text-[#3B82F6]" />
            )}
          </button>
        )}

        <span className="h-4 w-px bg-[#252C3D] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onOpenReverseEngineer}
          title="Import SQL DDL (Reverse Engineer)"
          aria-label="Import SQL"
          className="flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileCode2 className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span className="hidden 2xl:inline">Import SQL</span>
        </button>

        <button
          type="button"
          onClick={onGenerateSql}
          title="Generate SQL DDL"
          className="flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Code2 className="w-3.5 h-3.5 text-[#60A5FA]" />
          <span className="hidden sm:inline">Generate SQL</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          title="Export Hub"
          aria-label="Export"
          className="flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden 2xl:inline">Export</span>
        </button>

        <button
          type="button"
          onClick={onRunPreview}
          title="Open SQL Editor"
          className="flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span className="hidden sm:inline">Run Preview</span>
        </button>

        <button
          type="button"
          onClick={onToggleCopilot}
          title="Toggle AI Copilot (Ctrl+Shift+A)"
          aria-pressed={copilotOpen}
          className={`flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            copilotOpen
              ? 'bg-[#3B82F6]/20 border-[#3B82F6]/50 text-[#E6EAF2]'
              : 'bg-[#161B26] border-[#252C3D] hover:border-[#3B82F6]/50 text-[#C5CEE0] hover:text-[#E6EAF2]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5 text-[#60A5FA]" />
          <span className="hidden lg:inline">Copilot</span>
        </button>
      </div>
    </header>
  );
};
