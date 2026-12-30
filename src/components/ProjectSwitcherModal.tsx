import React, { useMemo, useState } from 'react';
import {
  X,
  FolderKanban,
  Plus,
  Copy,
  Trash2,
  Search,
  Layers,
  Check,
  Database,
} from 'lucide-react';
import { DIALECT_OPTIONS, type DatabaseProject, type SqlDialect } from '../types/schema';
import {
  PROJECT_TEMPLATES,
  type ProjectTemplateId,
} from '../data/projectTemplates';
import { countProjectRows } from '../utils/projectStore';

interface ProjectSwitcherModalProps {
  open: boolean;
  projects: DatabaseProject[];
  activeProjectId: string;
  onClose: () => void;
  onSelectProject: (id: string) => void;
  onCreateFromTemplate: (
    templateId: ProjectTemplateId,
    options: { name: string; dialect: SqlDialect }
  ) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
}

export const ProjectSwitcherModal: React.FC<ProjectSwitcherModalProps> = ({
  open,
  projects,
  activeProjectId,
  onClose,
  onSelectProject,
  onCreateFromTemplate,
  onDuplicateProject,
  onDeleteProject,
}) => {
  const [tab, setTab] = useState<'projects' | 'templates'>('projects');
  const [search, setSearch] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState<ProjectTemplateId>('ecommerce');
  const [newName, setNewName] = useState('');
  const [newDialect, setNewDialect] = useState<SqlDialect>('postgres');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.dialect.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
    );
  }, [projects, search]);

  if (!open) return null;

  const selectedMeta = PROJECT_TEMPLATES.find((t) => t.id === selectedTemplate)!;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Project Switcher and Templates"
        className="w-full max-w-3xl max-h-[82vh] bg-[#11151E] border border-[#252C3D] rounded-lg shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#252C3D] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-[#3B82F6]/15 border border-[#3B82F6]/30 flex items-center justify-center">
              <FolderKanban className="w-4 h-4 text-[#60A5FA]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#E6EAF2]">Projects & Starter Templates</h2>
              <p className="text-[11px] text-[#94A0B8]">
                Switch between local databases or spin up a fresh schema from a template.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close project switcher"
            className="p-1.5 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-4 border-b border-[#252C3D] flex items-center gap-4 shrink-0 bg-[#0F131C]">
          <button
            type="button"
            onClick={() => setTab('projects')}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
              tab === 'projects'
                ? 'border-[#3B82F6] text-[#E6EAF2]'
                : 'border-transparent text-[#94A0B8] hover:text-[#E6EAF2]'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            My Projects
            <span className="font-mono text-[10px] text-[#68758E] tabular-nums">
              ({projects.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab('templates')}
            className={`py-2.5 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${
              tab === 'templates'
                ? 'border-[#3B82F6] text-[#E6EAF2]'
                : 'border-transparent text-[#94A0B8] hover:text-[#E6EAF2]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Starter Templates
            <span className="font-mono text-[10px] text-[#68758E] tabular-nums">
              ({PROJECT_TEMPLATES.length})
            </span>
          </button>
        </div>

        {/* Content */}
        {tab === 'projects' ? (
          <div className="flex-1 flex flex-col min-h-0 p-4 gap-3 overflow-hidden">
            <div className="flex items-center gap-2 shrink-0">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#68758E] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Filter projects"
                  placeholder="Filter saved projects..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded pl-8 pr-3 py-1.5 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setTab('templates')}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New Project
              </button>
            </div>

            <div className="flex-1 overflow-y-auto flex flex-col gap-2 pr-1">
              {filteredProjects.map((p) => {
                const isActive = p.id === activeProjectId;
                const rowCount = countProjectRows(p);
                const confirming = confirmDeleteId === p.id;
                const updatedLabel = new Date(p.updatedAt).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <div
                    key={p.id}
                    className={`p-3 rounded-md border flex items-center justify-between gap-3 transition-colors ${
                      isActive
                        ? 'bg-[#3B82F6]/10 border-[#3B82F6]/45'
                        : 'bg-[#161B26] border-[#252C3D] hover:border-[#323B52]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProject(p.id);
                        onClose();
                      }}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-[#E6EAF2] truncate">
                          {p.name}
                        </span>
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#0B0E14] border border-[#252C3D] text-[#60A5FA]">
                          {p.dialect}
                        </span>
                        {isActive && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#10B981]">
                            <Check className="w-3 h-3" />
                            Active
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-[11px] font-mono text-[#94A0B8] tabular-nums">
                        <span>{p.schema.tables.length} tables</span>
                        <span>{p.schema.views.length} views</span>
                        <span>{p.schema.enums.length} enums</span>
                        <span>{rowCount} rows</span>
                        <span className="text-[#68758E] font-sans ml-auto">Updated {updatedLabel}</span>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onDuplicateProject(p.id)}
                        aria-label={`Duplicate project ${p.name}`}
                        title="Duplicate project"
                        className="p-1.5 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>

                      {projects.length > 1 && (
                        confirming ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteProject(p.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-2 py-1 text-[10.5px] font-semibold bg-[#EF4444] hover:bg-[#DC2626] text-white rounded"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-1 text-[10.5px] text-[#94A0B8] hover:text-[#E6EAF2]"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(p.id)}
                            aria-label={`Delete project ${p.name}`}
                            title="Delete project"
                            className="p-1.5 text-[#94A0B8] hover:text-[#EF4444] hover:bg-[#1D2432] rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}

              {filteredProjects.length === 0 && (
                <div className="py-10 text-center text-xs text-[#68758E]">
                  No saved projects match &ldquo;{search}&rdquo;.
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PROJECT_TEMPLATES.map((tpl) => {
                const selected = selectedTemplate === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      setSelectedTemplate(tpl.id);
                      setNewName(tpl.id === 'blank' ? 'Untitled Database' : tpl.name);
                      setNewDialect(tpl.defaultDialect);
                    }}
                    className={`p-3.5 rounded-lg border text-left transition-colors flex flex-col gap-2 ${
                      selected
                        ? 'bg-[#3B82F6]/12 border-[#3B82F6]'
                        : 'bg-[#161B26] border-[#252C3D] hover:border-[#323B52]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-semibold text-[#E6EAF2]">{tpl.name}</span>
                      {selected && <Check className="w-4 h-4 text-[#60A5FA] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-[#94A0B8] leading-relaxed">{tpl.tagline}</p>
                    <div className="mt-auto pt-1 flex items-center justify-between text-[10px] font-mono text-[#68758E] tabular-nums">
                      <span>
                        {tpl.tableCount} tbl · {tpl.viewCount} view · {tpl.enumCount} enum
                      </span>
                      <span className="text-[#94A0B8]">{tpl.tags.join(' / ')}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="p-4 border-t border-[#252C3D] bg-[#0F131C] flex flex-wrap items-end justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-end gap-3 flex-1 min-w-[260px]">
                <div className="flex-1 min-w-[180px]">
                  <label className="block text-[10.5px] text-[#94A0B8] mb-1">Project Name</label>
                  <input
                    type="text"
                    aria-label="New project name"
                    value={newName}
                    placeholder={selectedMeta.id === 'blank' ? 'Untitled Database' : selectedMeta.name}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1.5 text-xs text-[#E6EAF2] outline-none"
                  />
                </div>
                <div className="w-44">
                  <label className="block text-[10.5px] text-[#94A0B8] mb-1">Target Dialect</label>
                  <select
                    aria-label="New project dialect"
                    value={newDialect}
                    onChange={(e) => setNewDialect(e.target.value as SqlDialect)}
                    className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
                  >
                    {DIALECT_OPTIONS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 text-xs font-medium text-[#C5CEE0] hover:text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] rounded"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const fallback =
                      selectedMeta.id === 'blank' ? 'Untitled Database' : selectedMeta.name;
                    onCreateFromTemplate(selectedTemplate, {
                      name: newName.trim() || fallback,
                      dialect: newDialect,
                    });
                    setNewName('');
                    setTab('projects');
                    onClose();
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#10B981] hover:bg-[#059669] rounded transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create & Open
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
