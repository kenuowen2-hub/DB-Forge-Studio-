import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  Copy,
  KeyRound,
  Link2,
  ChevronUp,
  ChevronDown,
  Table,
  Eye,
  ListFilter,
  Play,
  ShieldCheck,
  Layers,
  PanelRightClose,
} from 'lucide-react';
import {
  ABSTRACT_DATA_TYPES,
  CARDINALITIES,
  REFERENTIAL_ACTIONS,
  createId,
  type AbstractDataType,
  type CanonicalSchema,
  type Cardinality,
  type ForeignKey,
  type ReferentialAction,
  type SchemaColumn,
  type SchemaEnum,
  type SchemaTable,
  type SchemaView,
} from '../types/schema';

interface RightInspectorProps {
  schema: CanonicalSchema;
  selectedTableId: string | null;
  selectedColumnId: string | null;
  selectedFkId: string | null;
  selectedViewId: string | null;
  selectedEnumId: string | null;
  onSelectColumn: (tableId: string, colId: string | null) => void;
  onUpdateTable: (tableId: string, updater: (t: SchemaTable) => SchemaTable) => void;
  onDuplicateTable: (tableId: string) => void;
  onDeleteTable: (tableId: string) => void;
  onUpdateFk: (fkId: string, updater: (fk: ForeignKey) => ForeignKey) => void;
  onDeleteFk: (fkId: string) => void;
  onCreateForeignKey: (
    srcTblId: string,
    srcCol: string,
    tgtTblId: string,
    tgtCol: string
  ) => void;
  onUpdateView: (viewId: string, updater: (v: SchemaView) => SchemaView) => void;
  onDeleteView: (viewId: string) => void;
  onRunViewSql: (view: SchemaView) => void;
  onUpdateEnum: (enumId: string, updater: (en: SchemaEnum) => SchemaEnum) => void;
  onDeleteEnum: (enumId: string) => void;
  onAddTable: () => void;
  onOpenIndexWizard?: (tableId: string) => void;
  onClose?: () => void;
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  schema,
  selectedTableId,
  selectedColumnId,
  selectedFkId,
  selectedViewId,
  selectedEnumId,
  onSelectColumn,
  onUpdateTable,
  onDuplicateTable,
  onDeleteTable,
  onUpdateFk,
  onDeleteFk,
  onCreateForeignKey,
  onUpdateView,
  onDeleteView,
  onRunViewSql,
  onUpdateEnum,
  onDeleteEnum,
  onAddTable,
  onOpenIndexWizard,
  onClose,
}) => {
  const [tableSubTab, setTableSubTab] = useState<'columns' | 'indexes' | 'relations' | 'checks'>('columns');
  const [newIdxCols, setNewIdxCols] = useState<string[]>([]);
  const [newIdxUnique, setNewIdxUnique] = useState(false);
  const [newCheckName, setNewCheckName] = useState('');
  const [newCheckExpr, setNewCheckExpr] = useState('');
  const [newEnumVal, setNewEnumVal] = useState('');

  const selectedFk = schema.foreignKeys.find((f) => f.id === selectedFkId);
  const selectedView = schema.views.find((v) => v.id === selectedViewId);
  const selectedEnum = schema.enums.find((e) => e.id === selectedEnumId);
  const selectedTable = schema.tables.find((t) => t.id === selectedTableId);
  const selectedCol = selectedTable?.columns.find((c) => c.id === selectedColumnId);

  // SQL View Inspector
  if (selectedView) {
    return (
      <aside className="w-[300px] shrink-0 bg-[#11151E] border-l border-[#252C3D] flex flex-col overflow-hidden">
        <div className="h-10 px-3 border-b border-[#252C3D] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E6EAF2] min-w-0">
            <Eye className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
            <span className="truncate">SQL View</span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onDeleteView(selectedView.id)}
              aria-label="Delete view"
              title="Delete view"
              className="p-1 text-[#94A0B8] hover:text-[#EF4444] rounded hover:bg-[#1D2432] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Collapse right inspector"
                title="Hide Right Inspector (Ctrl+Alt+B)"
                className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] rounded hover:bg-[#1D2432] cursor-pointer"
              >
                <PanelRightClose className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="p-3 overflow-y-auto flex-1 flex flex-col gap-3 text-xs">
          <div>
            <label className="block text-[10.5px] text-[#94A0B8] mb-1">View Name</label>
            <input
              type="text"
              aria-label="View name"
              value={selectedView.name}
              onChange={(e) =>
                onUpdateView(selectedView.id, (v) => ({ ...v, name: e.target.value }))
              }
              className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
            />
          </div>

          <div>
            <label className="block text-[10.5px] text-[#94A0B8] mb-1">Comment</label>
            <input
              type="text"
              aria-label="View comment"
              placeholder="Describe what this view aggregates..."
              value={selectedView.comment || ''}
              onChange={(e) =>
                onUpdateView(selectedView.id, (v) => ({ ...v, comment: e.target.value }))
              }
              className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
            />
          </div>

          <div className="flex-1 flex flex-col min-h-[180px]">
            <label className="block text-[10.5px] text-[#94A0B8] mb-1">SELECT Query</label>
            <textarea
              aria-label="View SQL query"
              value={selectedView.query}
              onChange={(e) =>
                onUpdateView(selectedView.id, (v) => ({ ...v, query: e.target.value }))
              }
              spellCheck={false}
              className="flex-1 w-full bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-2 font-mono text-[11px] leading-relaxed text-[#E6EAF2] outline-none resize-none"
            />
          </div>

          <button
            type="button"
            onClick={() => onRunViewSql(selectedView)}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded transition-colors"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Open in SQL Editor
          </button>
        </div>
      </aside>
    );
  }

  // Enum Inspector
  if (selectedEnum) {
    const addEnumValue = () => {
      const val = newEnumVal.trim().toUpperCase().replace(/\s+/g, '_');
      if (!val || selectedEnum.values.includes(val)) return;
      onUpdateEnum(selectedEnum.id, (en) => ({ ...en, values: [...en.values, val] }));
      setNewEnumVal('');
    };

    const moveEnumValue = (idx: number, dir: -1 | 1) => {
      const next = idx + dir;
      if (next < 0 || next >= selectedEnum.values.length) return;
      onUpdateEnum(selectedEnum.id, (en) => {
        const copy = [...en.values];
        const [item] = copy.splice(idx, 1);
        copy.splice(next, 0, item);
        return { ...en, values: copy };
      });
    };

    const usedByCols = schema.tables.flatMap((t) =>
      t.columns.filter((c) => c.enumName === selectedEnum.name).map((c) => `${t.name}.${c.name}`)
    );

    return (
      <aside className="w-[300px] shrink-0 bg-[#11151E] border-l border-[#252C3D] flex flex-col overflow-hidden">
        <div className="h-10 px-3 border-b border-[#252C3D] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E6EAF2] min-w-0">
            <ListFilter className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />
            <span className="truncate">Enum Type</span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onDeleteEnum(selectedEnum.id)}
              aria-label="Delete enum"
              title="Delete enum"
              className="p-1 text-[#94A0B8] hover:text-[#EF4444] rounded hover:bg-[#1D2432] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Collapse right inspector"
                title="Hide Right Inspector (Ctrl+Alt+B)"
                className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] rounded hover:bg-[#1D2432] cursor-pointer"
              >
                <PanelRightClose className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="p-3 overflow-y-auto flex-1 flex flex-col gap-3 text-xs">
          <div>
            <label className="block text-[10.5px] text-[#94A0B8] mb-1">Enum Name</label>
            <input
              type="text"
              aria-label="Enum name"
              value={selectedEnum.name}
              onChange={(e) =>
                onUpdateEnum(selectedEnum.id, (en) => ({ ...en, name: e.target.value }))
              }
              className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="text-[10.5px] text-[#94A0B8]">
              Values ({selectedEnum.values.length})
            </div>
            {selectedEnum.values.map((val, idx) => (
              <div
                key={`${idx}_${val}`}
                className="flex items-center gap-1 bg-[#161B26] border border-[#252C3D] rounded px-2 py-1"
              >
                <input
                  type="text"
                  aria-label={`Enum value ${idx + 1}`}
                  value={val}
                  onChange={(e) =>
                    onUpdateEnum(selectedEnum.id, (en) => ({
                      ...en,
                      values: en.values.map((v, i) => (i === idx ? e.target.value : v)),
                    }))
                  }
                  className="flex-1 min-w-0 bg-transparent font-mono text-[11px] text-[#E6EAF2] outline-none"
                />
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveEnumValue(idx, -1)}
                  aria-label={`Move ${val} up`}
                  className="p-0.5 text-[#68758E] hover:text-[#E6EAF2] disabled:opacity-25"
                >
                  <ChevronUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === selectedEnum.values.length - 1}
                  onClick={() => moveEnumValue(idx, 1)}
                  aria-label={`Move ${val} down`}
                  className="p-0.5 text-[#68758E] hover:text-[#E6EAF2] disabled:opacity-25"
                >
                  <ChevronDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEnum(selectedEnum.id, (en) => ({
                      ...en,
                      values: en.values.filter((_, i) => i !== idx),
                    }))
                  }
                  aria-label={`Delete enum value ${val}`}
                  className="p-0.5 text-[#68758E] hover:text-[#EF4444]"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}

            <div className="flex items-center gap-1.5 mt-1">
              <input
                type="text"
                aria-label="New enum value"
                placeholder="NEW_VALUE"
                value={newEnumVal}
                onChange={(e) => setNewEnumVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') addEnumValue();
                }}
                className="flex-1 min-w-0 bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 font-mono text-[11px] text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
              />
              <button
                type="button"
                onClick={addEnumValue}
                disabled={!newEnumVal.trim()}
                className="px-2.5 py-1 text-[11px] font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 rounded"
              >
                Add
              </button>
            </div>
          </div>

          <div className="pt-2 border-t border-[#252C3D] text-[10.5px] text-[#94A0B8]">
            <div className="font-semibold text-[#C5CEE0] mb-1">Referenced By</div>
            {usedByCols.length === 0 ? (
              <p className="text-[#68758E]">
                No columns use this enum yet. Assign it in any column&apos;s Enum Type selector.
              </p>
            ) : (
              <div className="flex flex-col gap-0.5 font-mono text-[11px] text-[#C4B5FD]">
                {usedByCols.map((ref) => (
                  <span key={ref}>{ref}</span>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    );
  }

  // FK Inspector
  if (selectedFk) {
    const srcTbl = schema.tables.find((t) => t.id === selectedFk.sourceTableId);
    const tgtTbl = schema.tables.find((t) => t.id === selectedFk.targetTableId);

    return (
      <aside className="w-[300px] shrink-0 bg-[#11151E] border-l border-[#252C3D] flex flex-col overflow-hidden">
        <div className="h-10 px-3 border-b border-[#252C3D] flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#E6EAF2]">
            <Link2 className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>Relationship</span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onDeleteFk(selectedFk.id)}
              aria-label="Delete relationship"
              className="p-1 text-[#94A0B8] hover:text-[#EF4444] rounded hover:bg-[#1D2432] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Collapse right inspector"
                title="Hide Right Inspector (Ctrl+Alt+B)"
                className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] rounded hover:bg-[#1D2432] cursor-pointer"
              >
                <PanelRightClose className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="p-3 overflow-y-auto flex flex-col gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-[#94A0B8] mb-1">Constraint Name</label>
            <input
              type="text"
              value={selectedFk.name}
              onChange={(e) =>
                onUpdateFk(selectedFk.id, (fk) => ({ ...fk, name: e.target.value }))
              }
              className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
            />
          </div>

          <div className="p-2.5 rounded bg-[#161B26] border border-[#252C3D] font-mono text-[11px] text-[#C5CEE0]">
            <div className="text-[#94A0B8] text-[10px] mb-1">Link</div>
            <div>
              {srcTbl?.name}.{selectedFk.sourceColumn} → {tgtTbl?.name}.{selectedFk.targetColumn}
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#94A0B8] mb-1">Cardinality</label>
            <div className="grid grid-cols-3 gap-1 bg-[#161B26] p-1 rounded border border-[#252C3D]">
              {CARDINALITIES.map((card) => (
                <button
                  key={card}
                  type="button"
                  onClick={() =>
                    onUpdateFk(selectedFk.id, (fk) => ({ ...fk, cardinality: card as Cardinality }))
                  }
                  className={`py-1 rounded font-mono text-[11px] font-medium transition-colors ${
                    selectedFk.cardinality === card
                      ? 'bg-[#3B82F6] text-white'
                      : 'text-[#94A0B8] hover:text-[#E6EAF2]'
                  }`}
                >
                  {card}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] text-[#94A0B8] mb-1">ON DELETE</label>
            <select
              value={selectedFk.onDelete}
              onChange={(e) =>
                onUpdateFk(selectedFk.id, (fk) => ({
                  ...fk,
                  onDelete: e.target.value as ReferentialAction,
                }))
              }
              className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
            >
              {REFERENTIAL_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-[#94A0B8] mb-1">ON UPDATE</label>
            <select
              value={selectedFk.onUpdate}
              onChange={(e) =>
                onUpdateFk(selectedFk.id, (fk) => ({
                  ...fk,
                  onUpdate: e.target.value as ReferentialAction,
                }))
              }
              className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
            >
              {REFERENTIAL_ACTIONS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        </div>
      </aside>
    );
  }

  // Empty Inspector
  if (!selectedTable) {
    return (
      <aside className="w-[300px] shrink-0 bg-[#11151E] border-l border-[#252C3D] flex flex-col overflow-hidden h-full">
        {onClose && (
          <div className="h-10 px-3 border-b border-[#252C3D] flex items-center justify-between shrink-0">
            <span className="text-xs font-semibold text-[#C5CEE0]">Inspector</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Collapse right inspector"
              title="Hide Right Inspector (Ctrl+Alt+B)"
              className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] rounded hover:bg-[#1D2432] cursor-pointer"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <Table className="w-7 h-7 text-[#475569] mb-3" />
          <p className="text-xs font-semibold text-[#C5CEE0]">Inspector</p>
          <p className="text-[11px] text-[#68758E] mt-1 leading-relaxed">
            Select a table, column, or relationship connector on the canvas to edit its properties.
          </p>
          <button
            type="button"
            onClick={onAddTable}
            className="mt-4 flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#E6EAF2] bg-[#161B26] border border-[#252C3D] hover:border-[#3B82F6] rounded transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Table
          </button>
        </div>
      </aside>
    );
  }

  const updateColumn = (colId: string, patch: Partial<SchemaColumn>) => {
    onUpdateTable(selectedTable.id, (t) => ({
      ...t,
      columns: t.columns.map((c) => (c.id === colId ? { ...c, ...patch } : c)),
    }));
  };

  const addColumn = () => {
    const newCol: SchemaColumn = {
      id: createId('col'),
      name: `column_${selectedTable.columns.length + 1}`,
      type: 'VARCHAR',
      length: '255',
      primaryKey: false,
      autoIncrement: false,
      notNull: false,
      unique: false,
    };
    onUpdateTable(selectedTable.id, (t) => ({
      ...t,
      columns: [...t.columns, newCol],
    }));
    onSelectColumn(selectedTable.id, newCol.id);
  };

  const deleteColumn = (colId: string) => {
    onUpdateTable(selectedTable.id, (t) => ({
      ...t,
      columns: t.columns.filter((c) => c.id !== colId),
    }));
    if (selectedColumnId === colId) onSelectColumn(selectedTable.id, null);
  };

  const moveColumn = (colId: string, dir: -1 | 1) => {
    onUpdateTable(selectedTable.id, (t) => {
      const idx = t.columns.findIndex((c) => c.id === colId);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= t.columns.length) return t;
      const copy = [...t.columns];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return { ...t, columns: copy };
    });
  };

  const tableFks = schema.foreignKeys.filter(
    (f) => f.sourceTableId === selectedTable.id || f.targetTableId === selectedTable.id
  );

  return (
    <aside className="w-[300px] shrink-0 bg-[#11151E] border-l border-[#252C3D] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="h-10 px-3 border-b border-[#252C3D] flex items-center justify-between gap-2 shrink-0">
        <span className="font-mono text-xs font-semibold text-[#E6EAF2] truncate">
          {selectedTable.name}
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onDuplicateTable(selectedTable.id)}
            aria-label="Duplicate selected table"
            title="Duplicate table"
            className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDeleteTable(selectedTable.id)}
            aria-label="Delete selected table"
            title="Delete table"
            className="p-1 text-[#94A0B8] hover:text-[#EF4444] hover:bg-[#1D2432] rounded cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Collapse right inspector"
              title="Hide Right Inspector (Ctrl+Alt+B)"
              className="p-1 text-[#94A0B8] hover:text-[#E6EAF2] hover:bg-[#1D2432] rounded cursor-pointer"
            >
              <PanelRightClose className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Table Name & Comment */}
      <div className="p-3 border-b border-[#252C3D] flex flex-col gap-2 shrink-0">
        <div>
          <label className="block text-[10.5px] text-[#94A0B8] mb-1">Table Name</label>
          <input
            type="text"
            aria-label="Table name"
            value={selectedTable.name}
            onChange={(e) =>
              onUpdateTable(selectedTable.id, (t) => ({ ...t, name: e.target.value }))
            }
            className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1.5 font-mono text-xs text-[#E6EAF2] outline-none"
          />
        </div>
        <div>
          <label className="block text-[10.5px] text-[#94A0B8] mb-1">Comment</label>
          <input
            type="text"
            aria-label="Table comment"
            placeholder="Describe table purpose..."
            value={selectedTable.comment || ''}
            onChange={(e) =>
              onUpdateTable(selectedTable.id, (t) => ({ ...t, comment: e.target.value }))
            }
            className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2.5 py-1 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
          />
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="grid grid-cols-4 border-b border-[#252C3D] shrink-0 text-[10.5px] font-medium">
        {(['columns', 'indexes', 'relations', 'checks'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setTableSubTab(tab)}
            className={`py-2 capitalize transition-colors border-b-2 whitespace-nowrap ${
              tableSubTab === tab
                ? 'border-[#3B82F6] text-[#E6EAF2]'
                : 'border-transparent text-[#94A0B8] hover:text-[#E6EAF2]'
            }`}
          >
            {tab === 'relations' ? 'FKs' : tab}
            {tab === 'columns' && (
              <span className="ml-0.5 font-mono text-[9.5px] text-[#68758E] tabular-nums">
                {selectedTable.columns.length}
              </span>
            )}
            {tab === 'checks' && selectedTable.checks.length > 0 && (
              <span className="ml-0.5 font-mono text-[9.5px] text-[#10B981] tabular-nums">
                {selectedTable.checks.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        {tableSubTab === 'columns' && (
          <>
            <div className="flex flex-col gap-1">
              {selectedTable.columns.map((col, idx) => {
                const active = selectedCol?.id === col.id;
                return (
                  <div
                    key={col.id}
                    className={`flex items-center gap-1 px-2 py-1.5 rounded border transition-colors ${
                      active
                        ? 'bg-[#1D2432] border-[#3B82F6]/60'
                        : 'bg-[#161B26] border-[#252C3D] hover:border-[#323B52]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectColumn(selectedTable.id, col.id)}
                      className="flex-1 flex items-center gap-1.5 text-left min-w-0"
                    >
                      {col.primaryKey && (
                        <KeyRound className="w-3 h-3 text-[#10B981] shrink-0" />
                      )}
                      <span className="font-mono text-[11.5px] text-[#E6EAF2] truncate">
                        {col.name}
                      </span>
                      <span className="ml-auto font-mono text-[10px] text-[#68758E] shrink-0">
                        {col.type}
                      </span>
                    </button>
                    <div className="flex items-center shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveColumn(col.id, -1)}
                        aria-label={`Move ${col.name} up`}
                        className="p-0.5 text-[#68758E] hover:text-[#E6EAF2] disabled:opacity-25"
                      >
                        <ChevronUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === selectedTable.columns.length - 1}
                        onClick={() => moveColumn(col.id, 1)}
                        aria-label={`Move ${col.name} down`}
                        className="p-0.5 text-[#68758E] hover:text-[#E6EAF2] disabled:opacity-25"
                      >
                        <ChevronDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteColumn(col.id)}
                        aria-label={`Delete column ${col.name}`}
                        className="p-0.5 text-[#68758E] hover:text-[#EF4444]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={addColumn}
                className="mt-1 flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] bg-[#3B82F6]/10 hover:bg-[#3B82F6]/15 border border-[#3B82F6]/30 rounded transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Column
              </button>
            </div>

            {selectedCol && (
              <div className="pt-3 border-t border-[#252C3D] flex flex-col gap-2.5">
                <div className="text-[11px] font-semibold text-[#C5CEE0]">
                  Column Properties
                </div>

                <div>
                  <label className="block text-[10.5px] text-[#94A0B8] mb-1">Name</label>
                  <input
                    type="text"
                    aria-label="Column name"
                    value={selectedCol.name}
                    onChange={(e) => updateColumn(selectedCol.id, { name: e.target.value })}
                    className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 font-mono text-xs text-[#E6EAF2] outline-none"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="block text-[10.5px] text-[#94A0B8] mb-1">Type</label>
                    <select
                      aria-label="Column data type"
                      value={selectedCol.type}
                      onChange={(e) =>
                        updateColumn(selectedCol.id, {
                          type: e.target.value as AbstractDataType,
                        })
                      }
                      className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 font-mono text-xs text-[#E6EAF2] outline-none"
                    >
                      {ABSTRACT_DATA_TYPES.map((dt) => (
                        <option key={dt} value={dt}>
                          {dt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10.5px] text-[#94A0B8] mb-1">Length</label>
                    <input
                      type="text"
                      aria-label="Column length or precision"
                      placeholder="e.g. 255"
                      value={selectedCol.length || ''}
                      onChange={(e) => updateColumn(selectedCol.id, { length: e.target.value })}
                      className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 font-mono text-xs text-[#E6EAF2] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#C5CEE0]">
                  <label className="flex items-center gap-1.5 cursor-pointer bg-[#161B26] border border-[#252C3D] rounded px-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={selectedCol.primaryKey}
                      onChange={(e) =>
                        updateColumn(selectedCol.id, {
                          primaryKey: e.target.checked,
                          notNull: e.target.checked ? true : selectedCol.notNull,
                        })
                      }
                      className="accent-[#10B981]"
                    />
                    Primary Key
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer bg-[#161B26] border border-[#252C3D] rounded px-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={selectedCol.autoIncrement}
                      onChange={(e) =>
                        updateColumn(selectedCol.id, { autoIncrement: e.target.checked })
                      }
                      className="accent-[#3B82F6]"
                    />
                    Auto-Inc
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer bg-[#161B26] border border-[#252C3D] rounded px-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={selectedCol.notNull}
                      onChange={(e) =>
                        updateColumn(selectedCol.id, { notNull: e.target.checked })
                      }
                      className="accent-[#3B82F6]"
                    />
                    Not Null
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer bg-[#161B26] border border-[#252C3D] rounded px-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={selectedCol.unique}
                      onChange={(e) =>
                        updateColumn(selectedCol.id, { unique: e.target.checked })
                      }
                      className="accent-[#38BDF8]"
                    />
                    Unique
                  </label>
                </div>

                <div>
                  <label className="block text-[10.5px] text-[#94A0B8] mb-1">Default Value</label>
                  <input
                    type="text"
                    placeholder="e.g. 'ACTIVE' or 0"
                    value={selectedCol.defaultValue || ''}
                    onChange={(e) =>
                      updateColumn(selectedCol.id, { defaultValue: e.target.value })
                    }
                    className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 font-mono text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                  />
                </div>

                {schema.enums.length > 0 && (
                  <div>
                    <label className="block text-[10.5px] text-[#94A0B8] mb-1">Enum Type</label>
                    <select
                      aria-label="Column enum type"
                      value={selectedCol.enumName || ''}
                      onChange={(e) =>
                        updateColumn(selectedCol.id, {
                          enumName: e.target.value || undefined,
                        })
                      }
                      className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 font-mono text-xs text-[#E6EAF2] outline-none"
                    >
                      <option value="">None</option>
                      {schema.enums.map((en) => (
                        <option key={en.id} value={en.name}>
                          {en.name} ({en.values.length})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[10.5px] text-[#94A0B8] mb-1">Check Constraint</label>
                  <input
                    type="text"
                    placeholder="e.g. amount > 0"
                    value={selectedCol.checkConstraint || ''}
                    onChange={(e) =>
                      updateColumn(selectedCol.id, { checkConstraint: e.target.value })
                    }
                    className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 font-mono text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] text-[#94A0B8] mb-1">Comment</label>
                  <input
                    type="text"
                    placeholder="Column note..."
                    value={selectedCol.comment || ''}
                    onChange={(e) => updateColumn(selectedCol.id, { comment: e.target.value })}
                    className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 text-xs text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
                  />
                </div>
              </div>
            )}
          </>
        )}

        {tableSubTab === 'indexes' && (
          <div className="flex flex-col gap-3">
            {onOpenIndexWizard && (
              <button
                type="button"
                onClick={() => onOpenIndexWizard(selectedTable.id)}
                className="w-full py-2 px-3 rounded border border-[#3B82F6]/45 bg-[#1D2940]/70 hover:bg-[#1D2940] text-[#93C5FD] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Layers className="w-3.5 h-3.5" />
                Open Composite Index Wizard
              </button>
            )}
            {selectedTable.indexes.map((idx) => (
              <div
                key={idx.id}
                className="p-2.5 rounded bg-[#161B26] border border-[#252C3D] flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[11.5px] text-[#E6EAF2] truncate">
                    {idx.name}
                  </div>
                  <div className="font-mono text-[10.5px] text-[#94A0B8] mt-0.5 break-words">
                    (
                    {idx.columns
                      .map((c, i) =>
                        idx.columnDirections?.[i] === 'DESC' ? `${c} DESC` : c
                      )
                      .join(', ')}
                    ) {idx.unique ? '· UNIQUE' : `· ${idx.type || 'BTREE'}`}
                  </div>
                  {idx.whereClause && (
                    <div className="font-mono text-[9.5px] text-[#F59E0B]/90 mt-0.5 truncate">
                      WHERE {idx.whereClause}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateTable(selectedTable.id, (t) => ({
                      ...t,
                      indexes: t.indexes.filter((i) => i.id !== idx.id),
                    }))
                  }
                  aria-label={`Delete index ${idx.name}`}
                  className="text-[#68758E] hover:text-[#EF4444] p-0.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}

            <div className="pt-2 border-t border-[#252C3D] flex flex-col gap-2">
              <div className="text-[11px] font-semibold text-[#C5CEE0]">Add Composite Index</div>
              <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                {selectedTable.columns.map((c) => {
                  const checked = newIdxCols.includes(c.name);
                  return (
                    <label
                      key={c.id}
                      className="flex items-center gap-2 text-[11px] font-mono text-[#C5CEE0] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setNewIdxCols((prev) =>
                            checked ? prev.filter((n) => n !== c.name) : [...prev, c.name]
                          )
                        }
                        className="accent-[#3B82F6]"
                      />
                      {c.name}
                    </label>
                  );
                })}
              </div>
              <label className="flex items-center gap-2 text-[11px] text-[#94A0B8] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newIdxUnique}
                  onChange={(e) => setNewIdxUnique(e.target.checked)}
                  className="accent-[#38BDF8]"
                />
                Unique index
              </label>
              <button
                type="button"
                disabled={newIdxCols.length === 0}
                onClick={() => {
                  const idxName = `idx_${selectedTable.name}_${newIdxCols.join('_')}`;
                  onUpdateTable(selectedTable.id, (t) => ({
                    ...t,
                    indexes: [
                      ...t.indexes,
                      {
                        id: createId('idx'),
                        name: idxName,
                        columns: newIdxCols,
                        unique: newIdxUnique,
                        type: 'BTREE',
                      },
                    ],
                  }));
                  setNewIdxCols([]);
                  setNewIdxUnique(false);
                }}
                className="py-1.5 text-xs font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 rounded transition-colors"
              >
                Create Index
              </button>
            </div>
          </div>
        )}

        {tableSubTab === 'relations' && (
          <div className="flex flex-col gap-2.5">
            {tableFks.length === 0 ? (
              <p className="text-[11px] text-[#68758E] py-3 text-center">
                No foreign keys connected to this table yet.
              </p>
            ) : (
              tableFks.map((fk) => {
                const src = schema.tables.find((t) => t.id === fk.sourceTableId);
                const tgt = schema.tables.find((t) => t.id === fk.targetTableId);
                return (
                  <div
                    key={fk.id}
                    className="p-2.5 rounded bg-[#161B26] border border-[#252C3D] flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[#FCD34D] truncate">
                        {fk.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteFk(fk.id)}
                        aria-label={`Delete foreign key ${fk.name}`}
                        className="text-[#68758E] hover:text-[#EF4444]"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="font-mono text-[10.5px] text-[#C5CEE0]">
                      {src?.name}.{fk.sourceColumn} → {tgt?.name}.{fk.targetColumn}
                    </div>
                    <div className="text-[10px] font-mono text-[#68758E]">
                      {fk.cardinality} · ON DELETE {fk.onDelete}
                    </div>
                  </div>
                );
              })
            )}

            <QuickAddFkForm
              sourceTable={selectedTable}
              allTables={schema.tables}
              onCreateForeignKey={onCreateForeignKey}
            />
          </div>
        )}

        {tableSubTab === 'checks' && (
          <div className="flex flex-col gap-3">
            {selectedTable.checks.length === 0 ? (
              <p className="text-[11px] text-[#68758E] py-3 text-center">
                No table-level CHECK constraints yet.
              </p>
            ) : (
              selectedTable.checks.map((chk) => (
                <div
                  key={chk.id}
                  className="p-2.5 rounded bg-[#161B26] border border-[#252C3D] flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <ShieldCheck className="w-3 h-3 text-[#10B981] shrink-0" />
                      <input
                        type="text"
                        aria-label={`Check constraint name ${chk.name}`}
                        value={chk.name}
                        onChange={(e) =>
                          onUpdateTable(selectedTable.id, (t) => ({
                            ...t,
                            checks: t.checks.map((c) =>
                              c.id === chk.id ? { ...c, name: e.target.value } : c
                            ),
                          }))
                        }
                        className="w-full min-w-0 bg-transparent font-mono text-[11px] text-[#E6EAF2] outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateTable(selectedTable.id, (t) => ({
                          ...t,
                          checks: t.checks.filter((c) => c.id !== chk.id),
                        }))
                      }
                      aria-label={`Delete check ${chk.name}`}
                      className="text-[#68758E] hover:text-[#EF4444] p-0.5"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                  <input
                    type="text"
                    aria-label={`Check expression ${chk.name}`}
                    value={chk.expression}
                    onChange={(e) =>
                      onUpdateTable(selectedTable.id, (t) => ({
                        ...t,
                        checks: t.checks.map((c) =>
                          c.id === chk.id ? { ...c, expression: e.target.value } : c
                        ),
                      }))
                    }
                    className="w-full bg-[#0B0E14] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1 font-mono text-[10.5px] text-[#34D399] outline-none"
                  />
                </div>
              ))
            )}

            <div className="pt-2 border-t border-[#252C3D] flex flex-col gap-2">
              <div className="text-[11px] font-semibold text-[#C5CEE0]">Add Check Constraint</div>
              <input
                type="text"
                aria-label="New check constraint name"
                placeholder={`chk_${selectedTable.name}_rule`}
                value={newCheckName}
                onChange={(e) => setNewCheckName(e.target.value)}
                className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1.5 font-mono text-[11px] text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
              />
              <input
                type="text"
                aria-label="New check constraint expression"
                placeholder="e.g. balance >= 0"
                value={newCheckExpr}
                onChange={(e) => setNewCheckExpr(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newCheckExpr.trim()) {
                    const name =
                      newCheckName.trim() ||
                      `chk_${selectedTable.name}_${selectedTable.checks.length + 1}`;
                    onUpdateTable(selectedTable.id, (t) => ({
                      ...t,
                      checks: [
                        ...t.checks,
                        { id: createId('chk'), name, expression: newCheckExpr.trim() },
                      ],
                    }));
                    setNewCheckName('');
                    setNewCheckExpr('');
                  }
                }}
                className="w-full bg-[#161B26] border border-[#252C3D] focus:border-[#3B82F6] rounded px-2 py-1.5 font-mono text-[11px] text-[#E6EAF2] placeholder:text-[#68758E] outline-none"
              />
              <button
                type="button"
                disabled={!newCheckExpr.trim()}
                onClick={() => {
                  const name =
                    newCheckName.trim() ||
                    `chk_${selectedTable.name}_${selectedTable.checks.length + 1}`;
                  onUpdateTable(selectedTable.id, (t) => ({
                    ...t,
                    checks: [
                      ...t.checks,
                      { id: createId('chk'), name, expression: newCheckExpr.trim() },
                    ],
                  }));
                  setNewCheckName('');
                  setNewCheckExpr('');
                }}
                className="py-1.5 text-xs font-medium text-white bg-[#10B981] hover:bg-[#059669] disabled:opacity-40 rounded transition-colors"
              >
                Add Check
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};

const QuickAddFkForm: React.FC<{
  sourceTable: SchemaTable;
  allTables: SchemaTable[];
  onCreateForeignKey: (
    srcTblId: string,
    srcCol: string,
    tgtTblId: string,
    tgtCol: string
  ) => void;
}> = ({ sourceTable, allTables, onCreateForeignKey }) => {
  const [srcCol, setSrcCol] = useState(sourceTable.columns[0]?.name || '');
  const otherTables = allTables.filter((t) => t.id !== sourceTable.id);
  const [tgtTblId, setTgtTblId] = useState(otherTables[0]?.id || '');
  const tgtTable = allTables.find((t) => t.id === tgtTblId);
  const [tgtCol, setTgtCol] = useState(tgtTable?.columns[0]?.name || '');

  if (otherTables.length === 0 || sourceTable.columns.length === 0) return null;

  return (
    <div className="pt-2 border-t border-[#252C3D] flex flex-col gap-2">
      <div className="text-[11px] font-semibold text-[#C5CEE0]">Add Foreign Key</div>
      <select
        aria-label="Source column"
        value={srcCol}
        onChange={(e) => setSrcCol(e.target.value)}
        className="w-full bg-[#161B26] border border-[#252C3D] rounded px-2 py-1 font-mono text-[11px] text-[#E6EAF2]"
      >
        {sourceTable.columns.map((c) => (
          <option key={c.id} value={c.name}>
            {sourceTable.name}.{c.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Target table"
        value={tgtTblId}
        onChange={(e) => {
          setTgtTblId(e.target.value);
          const nt = allTables.find((t) => t.id === e.target.value);
          setTgtCol(nt?.columns[0]?.name || '');
        }}
        className="w-full bg-[#161B26] border border-[#252C3D] rounded px-2 py-1 font-mono text-[11px] text-[#E6EAF2]"
      >
        {otherTables.map((t) => (
          <option key={t.id} value={t.id}>
            References {t.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Target column"
        value={tgtCol}
        onChange={(e) => setTgtCol(e.target.value)}
        className="w-full bg-[#161B26] border border-[#252C3D] rounded px-2 py-1 font-mono text-[11px] text-[#E6EAF2]"
      >
        {(tgtTable?.columns || []).map((c) => (
          <option key={c.id} value={c.name}>
            {tgtTable?.name}.{c.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => {
          if (srcCol && tgtTblId && tgtCol) {
            onCreateForeignKey(sourceTable.id, srcCol, tgtTblId, tgtCol);
          }
        }}
        className="py-1.5 text-xs font-medium text-white bg-[#3B82F6] hover:bg-[#2563EB] rounded transition-colors"
      >
        Create Foreign Key
      </button>
    </div>
  );
};
