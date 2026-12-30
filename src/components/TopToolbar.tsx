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
} from 'lucide-react';
import { DIALECT_OPTIONS, type SqlDialect } from '../types/schema';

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
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [editingName, setEditingName] = useState(false);

  return (
    <header className="h-12 shrink-0 bg-[#11151E] border-b border-[#252C3D] px-3 flex items-center justify-between gap-3 select-none overflow-x-auto">
      {/* Left: Brand + Active Project Name + Dialect */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-md bg-[#3B82F6]/15 border border-[#3B82F6]/30 flex items-center justify-center">
            <Database className="w-4 h-4 text-[#60A5FA]" />
          </div>
          <span className="text-[13px] font-semibold tracking-tight text-[#E6EAF2] whitespace-nowrap">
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

        <label className="flex items-center gap-1.5 text-[11px] text-[#94A0B8] shrink-0">
          <span className="hidden xl:inline whitespace-nowrap">Dialect</span>
          <select
            aria-label="Database dialect"
            value={dialect}
            onChange={(e) => onDialectChange(e.target.value as SqlDialect)}
            className="bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] text-[#E6EAF2] text-xs font-mono font-medium rounded px-2 py-1 outline-none focus-visible:ring-1 focus-visible:ring-[#3B82F6] cursor-pointer"
          >
            {DIALECT_OPTIONS.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Right: Command Palette, Undo/Redo, Save/Load, Import SQL, Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open Command Palette"
          title="Command Palette (Ctrl+K)"
          className="hidden xl:flex items-center gap-1.5 px-2 py-1.5 text-[11px] text-[#94A0B8] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6]/50 rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Search className="w-3 h-3 text-[#68758E]" />
          <span className="font-mono text-[10px]">Ctrl+K</span>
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
          title="Export .dbbuilder.json project file"
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Save</span>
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
          title="Load .dbbuilder.json project file"
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Load</span>
        </button>

        <button
          type="button"
          onClick={onResetSample}
          aria-label="Reset sample project"
          title="Reset to sample Core Ledger project"
          className="p-1.5 text-[#94A0B8] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        <span className="h-4 w-px bg-[#252C3D] mx-0.5 shrink-0" aria-hidden="true" />

        <button
          type="button"
          onClick={onOpenReverseEngineer}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <FileCode2 className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span className="hidden md:inline">Import SQL</span>
        </button>

        <button
          type="button"
          onClick={onGenerateSql}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Code2 className="w-3.5 h-3.5 text-[#60A5FA]" />
          <span>Generate SQL</span>
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#323B52] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Export</span>
        </button>

        <button
          type="button"
          onClick={onRunPreview}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          <span>Run Preview</span>
        </button>

        <button
          type="button"
          onClick={onToggleCopilot}
          title="Toggle AI Copilot (Ctrl+Shift+A)"
          aria-pressed={copilotOpen}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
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
