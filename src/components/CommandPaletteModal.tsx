import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Table,
  Columns3,
  Eye,
  ListFilter,
  TerminalSquare,
  FolderKanban,
  Zap,
  Compass,
  CornerDownLeft,
} from 'lucide-react';
import {
  filterCommandItems,
  type CommandCategory,
  type CommandPaletteItem,
} from '../utils/commandPalette';

interface CommandPaletteModalProps {
  open: boolean;
  items: CommandPaletteItem[];
  onClose: () => void;
  onExecute: (item: CommandPaletteItem) => void;
}

const CATEGORY_ICON: Record<CommandCategory, React.FC<{ className?: string }>> = {
  Action: Zap,
  Workspace: Compass,
  Table: Table,
  Column: Columns3,
  View: Eye,
  Enum: ListFilter,
  Query: TerminalSquare,
  Project: FolderKanban,
};

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  items,
  onClose,
  onExecute,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const filtered = useMemo(() => filterCommandItems(items, query, 40), [items, query]);
  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1));

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLButtonElement>(`[data-idx="${safeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [safeIndex, open]);

  if (!open) return null;

  const runItem = (item: CommandPaletteItem) => {
    onExecute(item);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-[2px] flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        className="w-full max-w-xl bg-[#11151E] border border-[#252C3D] rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[68vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div className="px-3.5 py-2.5 border-b border-[#252C3D] flex items-center gap-2.5 shrink-0">
          <Search className="w-4 h-4 text-[#68758E] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            aria-label="Command Palette search"
            placeholder="Jump to table, column, view, enum, query, project, or action..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[safeIndex]) {
                e.preventDefault();
                runItem(filtered[safeIndex]);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              }
            }}
            className="flex-1 bg-transparent text-sm text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
          />
          <span className="text-[10px] font-mono text-[#68758E] bg-[#161B26] border border-[#252C3D] px-1.5 py-0.5 rounded">
            Esc
          </span>
        </div>

        {/* Results */}
        <div ref={listRef} className="flex-1 overflow-y-auto p-1.5 flex flex-col gap-0.5">
          {filtered.map((item, idx) => {
            const Icon = CATEGORY_ICON[item.category];
            const isSelected = idx === safeIndex;
            return (
              <button
                key={item.id}
                data-idx={idx}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => runItem(item)}
                className={`w-full px-2.5 py-2 rounded-md flex items-center gap-2.5 text-left transition-colors ${
                  isSelected
                    ? 'bg-[#3B82F6]/20 text-[#E6EAF2]'
                    : 'text-[#C5CEE0] hover:bg-[#161B26]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isSelected ? 'text-[#60A5FA]' : 'text-[#68758E]'
                  }`}
                />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium truncate">{item.title}</div>
                  {item.subtitle && (
                    <div className="text-[10.5px] text-[#94A0B8] truncate font-mono">
                      {item.subtitle}
                    </div>
                  )}
                </div>
                <span className="text-[10px] font-mono text-[#68758E] shrink-0">
                  {item.shortcut || item.category}
                </span>
                {isSelected && (
                  <CornerDownLeft className="w-3 h-3 text-[#60A5FA] shrink-0" />
                )}
              </button>
            );
          })}

          {filtered.length === 0 && (
            <div className="py-10 text-center text-xs text-[#68758E]">
              No matches for &ldquo;{query}&rdquo;.
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-3.5 py-2 border-t border-[#252C3D] bg-[#0F131C] flex items-center justify-between text-[10px] text-[#68758E] shrink-0">
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Select</span>
            <span>Esc Close</span>
          </div>
          <span className="font-mono tabular-nums">{filtered.length} result(s)</span>
        </div>
      </div>
    </div>
  );
};
