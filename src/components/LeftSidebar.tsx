import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Network,
  Plug,
  TerminalSquare,
  Table2,
  GitCompareArrows,
  PackageOpen,
  Plus,
  Search,
  ChevronRight,
  ChevronDown,
  Table,
  Eye,
  ListFilter,
  KeyRound,
  X,
  Sparkles,
  LayoutDashboard,
  BookOpen,
  PanelLeftClose,
} from 'lucide-react';
import type { CanonicalSchema, WorkspaceTab } from '../types/schema';
import { searchSchemaObjects } from '../utils/schemaSearch';

interface LeftSidebarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  schema: CanonicalSchema;
  selectedTableId: string | null;
  selectedColumnId: string | null;
  selectedViewId: string | null;
  selectedEnumId: string | null;
  onSelectTable: (id: string) => void;
  onSelectColumn: (tableId: string, columnId: string) => void;
  onSelectView: (viewId: string) => void;
  onSelectEnum: (enumId: string) => void;
  onAddTable: () => void;
  onAddView: () => void;
  onAddEnum: () => void;
  issueCount: number;
  hasDiffChanges: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  desktopOpen?: boolean;
  onCollapseDesktop?: () => void;
}

const NAV_ITEMS: {
  id: WorkspaceTab;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Overview', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'schema', label: 'Schema Designer', shortLabel: 'ERD', icon: Network },
  { id: 'connections', label: 'Connections', shortLabel: 'Links', icon: Plug },
  { id: 'sql', label: 'SQL Editor', shortLabel: 'SQL', icon: TerminalSquare },
  { id: 'grid', label: 'Data Grid', shortLabel: 'Grid', icon: Table2 },
  { id: 'diff', label: 'Diff & Migrations', shortLabel: 'Diff', icon: GitCompareArrows },
  { id: 'export', label: 'Export Hub', shortLabel: 'Export', icon: PackageOpen },
  { id: 'ai', label: 'AI Architect', shortLabel: 'AI', icon: Sparkles },
  { id: 'training', label: 'Training Manual', shortLabel: 'Learn', icon: BookOpen },
];

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const idx = text.toLowerCase().indexOf(query);
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[#3B82F6]/30 text-[#E6EAF2] rounded-[2px] px-0.5">
        {text.slice(idx, idx + query.length)}
      </mark>
      {text.slice(idx + query.length)}
    </>
  );
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  activeTab,
  onTabChange,
  schema,
  selectedTableId,
  selectedColumnId,
  selectedViewId,
  selectedEnumId,
  onSelectTable,
  onSelectColumn,
  onSelectView,
  onSelectEnum,
  onAddTable,
  onAddView,
  onAddEnum,
  issueCount,
  hasDiffChanges,
  mobileOpen = false,
  onCloseMobile,
  desktopOpen = true,
  onCollapseDesktop,
}) => {
  const [explorerOpen, setExplorerOpen] = useState(true);
  const [filterText, setFilterText] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement;
      const typing =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable;
      if (typing) return;
      e.preventDefault();
      setExplorerOpen(true);
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const searchResult = useMemo(
    () => searchSchemaObjects(schema, filterText),
    [schema, filterText]
  );

  const hasAnyResults =
    searchResult.tableMatches.length > 0 ||
    searchResult.viewMatches.length > 0 ||
    searchResult.enumMatches.length > 0;

  return (
    <>
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
        />
      )}
      <aside
        aria-label="Workspace navigation and schema explorer"
        className={`fixed inset-y-0 left-0 z-50 w-[232px] lg:static lg:z-auto shrink-0 bg-[#11151E] border-r border-[#252C3D] flex flex-col overflow-hidden select-none transition-transform duration-200 lg:transition-[width,opacity,border-color] lg:ease-out ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${
          desktopOpen
            ? 'lg:w-[224px] lg:opacity-100'
            : 'lg:w-0 lg:opacity-0 lg:border-r-0 lg:pointer-events-none lg:invisible'
        }`}
      >
        <div className="w-[232px] lg:w-[224px] flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="flex items-center justify-between px-3 py-2 border-b border-[#252C3D] lg:hidden">
            <span className="text-xs font-semibold text-[#E6EAF2]">Navigation</span>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {onCollapseDesktop && (
            <div className="hidden lg:flex items-center justify-between h-8 px-3 border-b border-[#252C3D] shrink-0">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#68758E]">
                Explorer
              </span>
              <button
                type="button"
                onClick={onCollapseDesktop}
                aria-label="Collapse left sidebar"
                title="Collapse Left Sidebar (Ctrl+B)"
                className="p-1 -mr-1 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded transition-colors cursor-pointer"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        {/* Primary workspace tabs */}
        <nav aria-label="Workspaces" className="p-2 flex flex-col gap-0.5 border-b border-[#252C3D]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onTabChange(item.id);
                  onCloseMobile?.();
                }}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#3B82F6]/15 text-[#E6EAF2] border border-[#3B82F6]/30'
                    : 'text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] border border-transparent'
                }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#60A5FA]' : 'text-[#68758E]'}`} />
              <span className="flex-1 text-left truncate">{item.label}</span>
              {item.id === 'diff' && hasDiffChanges && (
                <span className="text-[10px] font-mono text-[#F59E0B] font-semibold">Δ</span>
              )}
              {item.id === 'schema' && issueCount > 0 && (
                <span className="text-[10px] font-mono text-[#F59E0B] tabular-nums">
                  {issueCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Quick-search Explorer section */}
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <div className="px-2.5 pt-2.5 pb-1.5 flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => setExplorerOpen((o) => !o)}
            className="flex items-center gap-1 text-[11px] font-semibold text-[#94A0B8] hover:text-[#E6EAF2]"
          >
            {explorerOpen || searchResult.isActive ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
            <span>Schema</span>
            <span className="font-mono text-[#68758E] tabular-nums ml-0.5">
              ({schema.tables.length})
            </span>
          </button>
          <button
            type="button"
            onClick={onAddTable}
            aria-label="Add table"
            title="Create new table"
            className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Always-accessible quick-search input */}
        <div className="px-2.5 pb-2">
          <div className="relative">
            <Search className="w-3 h-3 text-[#68758E] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              aria-label="Search tables and columns"
              placeholder="Search tables & columns..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setFilterText('');
                  searchInputRef.current?.blur();
                }
              }}
              className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] text-[11px] text-[#E6EAF2] placeholder:text-[#68758E] rounded pl-6 pr-6 py-1.5 outline-none transition-colors"
            />
            {filterText ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setFilterText('');
                  searchInputRef.current?.focus();
                }}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-[#68758E] hover:text-[#E6EAF2] rounded"
              >
                <X className="w-3 h-3" />
              </button>
            ) : (
              <span
                aria-hidden="true"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-[#68758E] pointer-events-none"
              >
                /
              </span>
            )}
          </div>

          {searchResult.isActive && (
            <div className="mt-1.5 px-0.5 flex items-center justify-between text-[10px] text-[#94A0B8] font-mono tabular-nums">
              <span>
                {searchResult.totalTableMatches} tbl
                {searchResult.totalColumnMatches > 0
                  ? ` · ${searchResult.totalColumnMatches} col`
                  : ''}
              </span>
              {searchResult.viewMatches.length + searchResult.enumMatches.length > 0 && (
                <span className="text-[#68758E]">
                  {searchResult.viewMatches.length + searchResult.enumMatches.length} other
                </span>
              )}
            </div>
          )}
        </div>

        {(explorerOpen || searchResult.isActive) && (
          <div className="flex-1 overflow-y-auto px-1.5 pb-3 flex flex-col gap-0.5">
            {searchResult.tableMatches.map(({ table: tbl, matchedColumns }) => {
              const isSelected = selectedTableId === tbl.id && !selectedColumnId;
              return (
                <div key={tbl.id} className="flex flex-col">
                  <button
                    type="button"
                    onClick={() => onSelectTable(tbl.id)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-[#1D2432] text-[#E6EAF2]'
                        : 'text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#161B26]'
                    }`}
                  >
                    <Table className="w-3.5 h-3.5 shrink-0 text-[#68758E]" />
                    <span className="flex-1 font-mono text-[11.5px] truncate">
                      {highlightMatch(tbl.name, searchResult.query)}
                    </span>
                    <span className="font-mono text-[10px] text-[#68758E] tabular-nums shrink-0">
                      {tbl.columns.length}
                    </span>
                  </button>

                  {searchResult.isActive && matchedColumns.length > 0 && (
                    <div className="ml-4 pl-2 border-l border-[#252C3D] flex flex-col gap-0.5 py-0.5">
                      {matchedColumns.map((col) => {
                        const isColActive =
                          selectedTableId === tbl.id && selectedColumnId === col.id;
                        return (
                          <button
                            key={col.id}
                            type="button"
                            onClick={() => onSelectColumn(tbl.id, col.id)}
                            className={`w-full flex items-center gap-1.5 px-1.5 py-1 rounded text-left transition-colors ${
                              isColActive
                                ? 'bg-[#3B82F6]/20 text-[#E6EAF2]'
                                : 'text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#161B26]'
                            }`}
                          >
                            {col.primaryKey && (
                              <KeyRound className="w-2.5 h-2.5 text-[#10B981] shrink-0" />
                            )}
                            <span className="flex-1 font-mono text-[10.5px] truncate">
                              {highlightMatch(col.name, searchResult.query)}
                            </span>
                            <span className="font-mono text-[9.5px] text-[#68758E] shrink-0">
                              {highlightMatch(col.type, searchResult.query)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {(!searchResult.isActive || searchResult.viewMatches.length > 0) && (
              <div className="mt-3 pt-2 border-t border-[#252C3D]/70">
                <div className="px-2 pb-1 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#68758E]">
                    Views ({searchResult.isActive ? searchResult.viewMatches.length : schema.views.length})
                  </span>
                  <button
                    type="button"
                    onClick={onAddView}
                    aria-label="Add view"
                    title="Create new SQL view"
                    className="p-0.5 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
                {searchResult.viewMatches.map((v) => {
                  const isViewActive = selectedViewId === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onSelectView(v.id)}
                      className={`w-full flex items-center gap-2 px-2 py-1 rounded text-left text-[11px] font-mono transition-colors ${
                        isViewActive
                          ? 'bg-[#1D2432] text-[#E6EAF2]'
                          : 'text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#161B26]'
                      }`}
                    >
                      <Eye className={`w-3 h-3 shrink-0 ${isViewActive ? 'text-[#38BDF8]' : 'text-[#68758E]'}`} />
                      <span className="truncate">
                        {highlightMatch(v.name, searchResult.query)}
                      </span>
                    </button>
                  );
                })}
                {!searchResult.isActive && schema.views.length === 0 && (
                  <div className="px-2 py-1 text-[10.5px] text-[#68758E]">No views yet</div>
                )}
              </div>
            )}

            {(!searchResult.isActive || searchResult.enumMatches.length > 0) && (
              <div className="mt-2 pt-2 border-t border-[#252C3D]/70">
                <div className="px-2 pb-1 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#68758E]">
                    Enums ({searchResult.isActive ? searchResult.enumMatches.length : schema.enums.length})
                  </span>
                  <button
                    type="button"
                    onClick={onAddEnum}
                    aria-label="Add enum"
                    title="Create new enum type"
                    className="p-0.5 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
                {searchResult.enumMatches.map((en) => {
                  const isEnumActive = selectedEnumId === en.id;
                  return (
                    <button
                      key={en.id}
                      type="button"
                      onClick={() => onSelectEnum(en.id)}
                      className={`w-full px-2 py-1 rounded text-left transition-colors ${
                        isEnumActive
                          ? 'bg-[#1D2432] text-[#E6EAF2]'
                          : 'text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#161B26]'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-[11px] font-mono truncate">
                        <ListFilter className={`w-3 h-3 shrink-0 ${isEnumActive ? 'text-[#A78BFA]' : 'text-[#68758E]'}`} />
                        <span className="truncate">
                          {highlightMatch(en.name, searchResult.query)}
                        </span>
                      </div>
                      {searchResult.isActive && (
                        <div className="ml-5 mt-0.5 text-[9.5px] font-mono text-[#68758E] truncate">
                          {en.values.join(', ')}
                        </div>
                      )}
                    </button>
                  );
                })}
                {!searchResult.isActive && schema.enums.length === 0 && (
                  <div className="px-2 py-1 text-[10.5px] text-[#68758E]">No enums yet</div>
                )}
              </div>
            )}

            {!hasAnyResults && (
              <div className="px-2 py-5 text-center flex flex-col items-center gap-2">
                <p className="text-[11px] text-[#68758E]">
                  No tables or columns match &ldquo;{filterText}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => setFilterText('')}
                  className="text-[11px] font-medium text-[#60A5FA] hover:text-[#93C5FD]"
                >
                  Clear search
                </button>
              </div>
            )}
          </div>
        )}
      </div>
        </div>
      </aside>
    </>
  );
};
