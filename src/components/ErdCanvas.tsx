import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  ZoomIn,
  ZoomOut,
  Maximize2,
  LayoutGrid,
  Link2,
  Copy,
  Trash2,
  KeyRound,
  X,
  FolderPlus,
  Download,
  Map as MapIcon,
  Layers,
  Palette,
  Check,
  ChevronDown,
} from 'lucide-react';
import type { CanonicalSchema, ForeignKey, SchemaGroup, SchemaTable } from '../types/schema';
import {
  ERD_CANVAS_THEMES,
  getErdCanvasTheme,
  loadErdCanvasTheme,
  saveErdCanvasTheme,
  type ErdCanvasThemeId,
} from '../utils/erdThemes';

export const TABLE_CARD_WIDTH = 264;
const HEADER_HEIGHT = 38;
const ROW_HEIGHT = 28;
const BODY_TOP_PAD = 4;
const GROUP_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#A78BFA', '#38BDF8', '#EC4899'];

interface ErdCanvasProps {
  schema: CanonicalSchema;
  projectName?: string;
  selectedTableId: string | null;
  selectedColumnId: string | null;
  selectedFkId: string | null;
  onSelectTable: (tableId: string | null) => void;
  onSelectColumn: (tableId: string, columnId: string) => void;
  onSelectFk: (fkId: string) => void;
  onMoveTable: (tableId: string, x: number, y: number) => void;
  onCommitMove: () => void;
  onAddTable: () => void;
  onDuplicateTable: (tableId: string) => void;
  onDeleteTable: (tableId: string) => void;
  onAutoArrange: () => void;
  onCreateForeignKey: (
    sourceTableId: string,
    sourceColumn: string,
    targetTableId: string,
    targetColumn: string
  ) => void;
  onAddGroup: (group?: Partial<SchemaGroup>) => void;
  onUpdateGroup: (groupId: string, patch: Partial<SchemaGroup>, commit?: boolean) => void;
  onMoveGroupWithTables: (groupId: string, dx: number, dy: number, memberIds: string[]) => void;
  onDeleteGroup: (groupId: string) => void;
  onOpenExportModal?: () => void;
  onOpenIndexWizard?: (tableId: string | null) => void;
  onNotify?: (title: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
}

function getColumnAnchorY(table: SchemaTable, colName: string): number {
  const idx = table.columns.findIndex((c) => c.name === colName);
  const safeIdx = idx === -1 ? 0 : idx;
  return table.y + HEADER_HEIGHT + BODY_TOP_PAD + safeIdx * ROW_HEIGHT + ROW_HEIGHT / 2;
}

function getTableHeight(table: SchemaTable): number {
  const footerH = table.indexes.length > 0 || table.uniqueConstraints.length > 0 ? 24 : 0;
  return HEADER_HEIGHT + BODY_TOP_PAD + Math.max(1, table.columns.length) * ROW_HEIGHT + 6 + footerH;
}

export const ErdCanvas: React.FC<ErdCanvasProps> = ({
  schema,
  projectName = 'DBForge Schema',
  selectedTableId,
  selectedColumnId,
  selectedFkId,
  onSelectTable,
  onSelectColumn,
  onSelectFk,
  onMoveTable,
  onCommitMove,
  onAddTable,
  onDuplicateTable,
  onDeleteTable,
  onAutoArrange,
  onCreateForeignKey,
  onAddGroup,
  onUpdateGroup,
  onMoveGroupWithTables,
  onDeleteGroup,
  onOpenExportModal,
  onOpenIndexWizard,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const didAutoFitRef = useRef(false);
  const minimapDragRef = useRef(false);
  const [pan, setPan] = useState({ x: 32, y: 56 });
  const [zoom, setZoom] = useState(0.8);
  const [viewportSize, setViewportSize] = useState({ width: 960, height: 600 });
  const [hoveredFkId, setHoveredFkId] = useState<string | null>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [themeId, setThemeId] = useState<ErdCanvasThemeId>(() => loadErdCanvasTheme());
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupNameDraft, setGroupNameDraft] = useState('');
  const [pendingSource, setPendingSource] = useState<{
    tableId: string;
    columnName: string;
  } | null>(null);

  const theme = useMemo(() => getErdCanvasTheme(themeId), [themeId]);

  useEffect(() => {
    saveErdCanvasTheme(themeId);
  }, [themeId]);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemeMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [themeMenuOpen]);

  const groups = useMemo(() => schema.groups ?? [], [schema.groups]);

  const dragRef = useRef<
    | { kind: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | {
        kind: 'table';
        tableId: string;
        startX: number;
        startY: number;
        origX: number;
        origY: number;
        moved: boolean;
      }
    | {
        kind: 'group-move';
        groupId: string;
        startX: number;
        startY: number;
        lastDx: number;
        lastDy: number;
        memberIds: string[];
        moved: boolean;
      }
    | {
        kind: 'group-resize';
        groupId: string;
        startX: number;
        startY: number;
        origW: number;
        origH: number;
        moved: boolean;
      }
    | null
  >(null);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const updateSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setViewportSize({ width: r.width, height: r.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const tableById = useMemo(
    () => new Map(schema.tables.map((t) => [t.id, t])),
    [schema.tables]
  );

  const fkColumnsByTable = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const fk of schema.foreignKeys) {
      if (!map.has(fk.sourceTableId)) map.set(fk.sourceTableId, new Set());
      map.get(fk.sourceTableId)!.add(fk.sourceColumn);
    }
    return map;
  }, [schema.foreignKeys]);

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      setZoom((z) => Math.max(0.35, Math.min(1.6, Number((z + delta).toFixed(2)))));
    } else {
      setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }));
    }
  };

  const startPan = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-table-card="true"]')) return;
    if ((e.target as HTMLElement).closest('[data-fk-path="true"]')) return;
    if ((e.target as HTMLElement).closest('[data-group-frame="true"]')) return;
    onSelectTable(null);
    dragRef.current = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const startTableDrag = (e: React.MouseEvent, tbl: SchemaTable) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (linkMode) return;
    onSelectTable(tbl.id);
    dragRef.current = {
      kind: 'table',
      tableId: tbl.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: tbl.x,
      origY: tbl.y,
      moved: false,
    };
  };

  const startGroupDrag = (e: React.MouseEvent, g: SchemaGroup) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const memberIds = schema.tables
      .filter((t) => {
        const cx = t.x + TABLE_CARD_WIDTH / 2;
        const cy = t.y + 40;
        return cx >= g.x && cx <= g.x + g.width && cy >= g.y && cy <= g.y + g.height;
      })
      .map((t) => t.id);

    dragRef.current = {
      kind: 'group-move',
      groupId: g.id,
      startX: e.clientX,
      startY: e.clientY,
      lastDx: 0,
      lastDy: 0,
      memberIds,
      moved: false,
    };
  };

  const startGroupResize = (e: React.MouseEvent, g: SchemaGroup) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    dragRef.current = {
      kind: 'group-resize',
      groupId: g.id,
      startX: e.clientX,
      startY: e.clientY,
      origW: g.width,
      origH: g.height,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (d.kind === 'pan') {
      setPan({ x: d.origX + (e.clientX - d.startX), y: d.origY + (e.clientY - d.startY) });
    } else if (d.kind === 'table') {
      const dx = (e.clientX - d.startX) / zoom;
      const dy = (e.clientY - d.startY) / zoom;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) d.moved = true;
      const nx = Math.round((d.origX + dx) / 10) * 10;
      const ny = Math.round((d.origY + dy) / 10) * 10;
      onMoveTable(d.tableId, nx, ny);
    } else if (d.kind === 'group-move') {
      const totalDx = Math.round(((e.clientX - d.startX) / zoom) / 10) * 10;
      const totalDy = Math.round(((e.clientY - d.startY) / zoom) / 10) * 10;
      const stepDx = totalDx - d.lastDx;
      const stepDy = totalDy - d.lastDy;
      if (stepDx !== 0 || stepDy !== 0) {
        d.moved = true;
        d.lastDx = totalDx;
        d.lastDy = totalDy;
        onMoveGroupWithTables(d.groupId, stepDx, stepDy, d.memberIds);
      }
    } else if (d.kind === 'group-resize') {
      const dx = (e.clientX - d.startX) / zoom;
      const dy = (e.clientY - d.startY) / zoom;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) d.moved = true;
      const width = Math.max(220, Math.round((d.origW + dx) / 10) * 10);
      const height = Math.max(160, Math.round((d.origH + dy) / 10) * 10);
      onUpdateGroup(d.groupId, { width, height }, false);
    }
  };

  const handleMouseUp = () => {
    const d = dragRef.current;
    if (d && d.kind !== 'pan' && d.moved) {
      onCommitMove();
    }
    dragRef.current = null;
  };

  const handleFitView = useCallback(() => {
    if (schema.tables.length === 0 || !viewportRef.current) {
      setPan({ x: 32, y: 64 });
      setZoom(1);
      return;
    }
    const rect = viewportRef.current.getBoundingClientRect();
    if (rect.width < 50 || rect.height < 50) return;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const g of groups) {
      minX = Math.min(minX, g.x);
      minY = Math.min(minY, g.y);
      maxX = Math.max(maxX, g.x + g.width);
      maxY = Math.max(maxY, g.y + g.height);
    }
    for (const t of schema.tables) {
      minX = Math.min(minX, t.x);
      minY = Math.min(minY, t.y);
      maxX = Math.max(maxX, t.x + TABLE_CARD_WIDTH);
      maxY = Math.max(maxY, t.y + getTableHeight(t));
    }
    const padX = 72;
    const topPad = 84;
    const bottomPad = 104;
    const availW = Math.max(100, rect.width - padX * 2);
    const availH = Math.max(100, rect.height - topPad - bottomPad);
    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const nextZoom = Math.max(0.35, Math.min(1.0, Math.min(availW / contentW, availH / contentH)));
    setZoom(Number(nextZoom.toFixed(2)));
    setPan({
      x: Math.round((rect.width - (maxX + minX) * nextZoom) / 2),
      y: Math.round(topPad + (availH - contentH * nextZoom) / 2 - minY * nextZoom),
    });
  }, [schema.tables, groups]);

  useEffect(() => {
    if (didAutoFitRef.current) return;
    const raf = requestAnimationFrame(() => {
      handleFitView();
      didAutoFitRef.current = true;
    });
    return () => cancelAnimationFrame(raf);
  }, [handleFitView]);

  const handleColumnClick = (
    e: React.MouseEvent,
    table: SchemaTable,
    columnId: string,
    columnName: string
  ) => {
    e.stopPropagation();
    if (linkMode) {
      if (!pendingSource) {
        setPendingSource({ tableId: table.id, columnName });
      } else {
        if (pendingSource.tableId !== table.id || pendingSource.columnName !== columnName) {
          onCreateForeignKey(
            pendingSource.tableId,
            pendingSource.columnName,
            table.id,
            columnName
          );
        }
        setPendingSource(null);
        setLinkMode(false);
      }
      return;
    }
    onSelectColumn(table.id, columnId);
  };

  // Minimap bounds & continuous drag-pan handlers
  const minimapMetrics = useMemo(() => {
    const MAP_W = 188;
    const MAP_H = 116;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const g of groups) {
      minX = Math.min(minX, g.x);
      minY = Math.min(minY, g.y);
      maxX = Math.max(maxX, g.x + g.width);
      maxY = Math.max(maxY, g.y + g.height);
    }
    for (const t of schema.tables) {
      minX = Math.min(minX, t.x);
      minY = Math.min(minY, t.y);
      maxX = Math.max(maxX, t.x + TABLE_CARD_WIDTH);
      maxY = Math.max(maxY, t.y + getTableHeight(t));
    }
    if (!Number.isFinite(minX)) return null;
    const pad = 96;
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;
    const spanW = Math.max(1, maxX - minX);
    const spanH = Math.max(1, maxY - minY);
    const scale = Math.min(MAP_W / spanW, MAP_H / spanH);
    const ox = (MAP_W - spanW * scale) / 2 - minX * scale;
    const oy = (MAP_H - spanH * scale) / 2 - minY * scale;

    const viewWorldX = -pan.x / zoom;
    const viewWorldY = -pan.y / zoom;
    const viewWorldW = viewportSize.width / zoom;
    const viewWorldH = viewportSize.height / zoom;

    return {
      MAP_W,
      MAP_H,
      scale,
      ox,
      oy,
      vx: viewWorldX * scale + ox,
      vy: viewWorldY * scale + oy,
      vw: viewWorldW * scale,
      vh: viewWorldH * scale,
    };
  }, [schema.tables, groups, pan, zoom, viewportSize]);

  const panCanvasToMinimapPoint = (svgEl: SVGSVGElement, clientX: number, clientY: number) => {
    if (!minimapMetrics) return;
    const rect = svgEl.getBoundingClientRect();
    const mx = Math.max(0, Math.min(minimapMetrics.MAP_W, clientX - rect.left));
    const my = Math.max(0, Math.min(minimapMetrics.MAP_H, clientY - rect.top));
    const worldX = (mx - minimapMetrics.ox) / minimapMetrics.scale;
    const worldY = (my - minimapMetrics.oy) / minimapMetrics.scale;
    setPan({
      x: Math.round(viewportSize.width / 2 - worldX * zoom),
      y: Math.round(viewportSize.height / 2 - worldY * zoom),
    });
  };

  const handleMinimapPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || !minimapMetrics) return;
    e.stopPropagation();
    minimapDragRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    panCanvasToMinimapPoint(e.currentTarget, e.clientX, e.clientY);
  };

  const handleMinimapPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!minimapDragRef.current) return;
    e.stopPropagation();
    panCanvasToMinimapPoint(e.currentTarget, e.clientX, e.clientY);
  };

  const handleMinimapPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!minimapDragRef.current) return;
    minimapDragRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if capture already released
    }
  };

  const renderFkCurve = (fk: ForeignKey) => {
    const src = tableById.get(fk.sourceTableId);
    const tgt = tableById.get(fk.targetTableId);
    if (!src || !tgt) return null;

    const sy = getColumnAnchorY(src, fk.sourceColumn);
    const ty = getColumnAnchorY(tgt, fk.targetColumn);
    const srcCenter = src.x + TABLE_CARD_WIDTH / 2;
    const tgtCenter = tgt.x + TABLE_CARD_WIDTH / 2;

    let sx: number;
    let tx: number;
    let c1x: number;
    let c2x: number;

    if (src.x + TABLE_CARD_WIDTH < tgt.x) {
      sx = src.x + TABLE_CARD_WIDTH;
      tx = tgt.x;
      const offset = Math.max(48, Math.abs(tx - sx) * 0.48);
      c1x = sx + offset;
      c2x = tx - offset;
    } else if (tgt.x + TABLE_CARD_WIDTH < src.x) {
      sx = src.x;
      tx = tgt.x + TABLE_CARD_WIDTH;
      const offset = Math.max(48, Math.abs(sx - tx) * 0.48);
      c1x = sx - offset;
      c2x = tx + offset;
    } else if (srcCenter <= tgtCenter) {
      sx = src.x + TABLE_CARD_WIDTH;
      tx = tgt.x + TABLE_CARD_WIDTH;
      const bulge = Math.max(64, Math.abs(sy - ty) * 0.25);
      c1x = sx + bulge;
      c2x = tx + bulge;
    } else {
      sx = src.x;
      tx = tgt.x;
      const bulge = Math.max(64, Math.abs(sy - ty) * 0.25);
      c1x = sx - bulge;
      c2x = tx - bulge;
    }

    const pathD = `M ${sx} ${sy} C ${c1x} ${sy}, ${c2x} ${ty}, ${tx} ${ty}`;
    const midX = (sx + 3 * c1x + 3 * c2x + tx) / 8;
    const midY = (sy + 3 * sy + 3 * ty + ty) / 8;

    const isHighlighted =
      selectedFkId === fk.id ||
      hoveredFkId === fk.id ||
      selectedTableId === fk.sourceTableId ||
      selectedTableId === fk.targetTableId;

    const stroke =
      selectedFkId === fk.id
        ? theme.fkSelectedStroke
        : isHighlighted
          ? theme.fkHighlightStroke
          : theme.fkStroke;

    return (
      <g
        key={fk.id}
        data-fk-path="true"
        className="cursor-pointer"
        style={isHighlighted && theme.fkGlowFilter ? { filter: theme.fkGlowFilter } : undefined}
        onMouseEnter={() => setHoveredFkId(fk.id)}
        onMouseLeave={() => setHoveredFkId(null)}
        onClick={(e) => {
          e.stopPropagation();
          onSelectFk(fk.id);
        }}
      >
        <path d={pathD} fill="none" stroke="transparent" strokeWidth={14} />
        <path
          d={pathD}
          fill="none"
          stroke={stroke}
          strokeWidth={isHighlighted ? 2.1 : 1.5}
          strokeDasharray={fk.cardinality === 'N:M' ? '5 3' : undefined}
        />
        <circle cx={sx} cy={sy} r={3.5} fill={theme.fkDotFill} stroke={stroke} strokeWidth={1.75} />
        <circle cx={tx} cy={ty} r={3.5} fill={stroke} />
        <g transform={`translate(${midX - 14}, ${midY - 9})`}>
          <rect
            width={28}
            height={18}
            rx={4}
            fill={isHighlighted ? theme.fkActiveBadgeBg : theme.fkBadgeBg}
            stroke={isHighlighted ? theme.fkActiveBadgeBorder : theme.fkBadgeBorder}
            strokeWidth={1}
          />
          <text
            x={14}
            y={12.5}
            textAnchor="middle"
            className="font-mono text-[9.5px] font-semibold select-none"
            fill={isHighlighted ? theme.fkActiveBadgeText : theme.fkBadgeText}
          >
            {fk.cardinality}
          </text>
        </g>
      </g>
    );
  };

  return (
    <div
      className="relative flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden"
      style={{ backgroundColor: theme.canvasBg }}
      data-erd-theme={theme.id}
    >
      {/* Canvas floating toolbar */}
      <div
        style={{ backgroundColor: theme.chromeBg, borderColor: theme.chromeBorder }}
        className="absolute top-3 left-3 z-20 flex items-center gap-1 border rounded-md p-1 shadow-lg backdrop-blur-[2px]"
      >
        <button
          type="button"
          onClick={onAddTable}
          style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium hover:brightness-110 rounded transition-all whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          New Table
        </button>

        <button
          type="button"
          onClick={() => {
            setLinkMode((m) => !m);
            setPendingSource(null);
          }}
          style={
            linkMode
              ? undefined
              : { color: theme.chromeText }
          }
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
            linkMode
              ? 'bg-[#F59E0B]/20 text-[#FCD34D] border border-[#F59E0B]/40'
              : 'hover:opacity-100 opacity-85 hover:bg-slate-500/15'
          }`}
        >
          <Link2 className="w-3.5 h-3.5" />
          {linkMode ? 'Cancel Link' : 'Add Relation'}
        </button>

        <button
          type="button"
          onClick={() => onAddGroup()}
          title="Add a visual domain group frame behind tables"
          style={{ color: theme.chromeText }}
          className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium opacity-85 hover:opacity-100 hover:bg-slate-500/15 rounded transition-colors whitespace-nowrap"
        >
          <FolderPlus className="w-3.5 h-3.5" />
          Add Group
        </button>

        <span
          className="w-px h-5"
          style={{ backgroundColor: theme.chromeDivider }}
          aria-hidden="true"
        />

        <button
          type="button"
          onClick={onAutoArrange}
          title="Auto-arrange tables on canvas"
          style={{ color: theme.chromeText }}
          className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium opacity-85 hover:opacity-100 hover:bg-slate-500/15 rounded transition-colors whitespace-nowrap"
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          Auto-Arrange
        </button>

        {onOpenIndexWizard && (
          <button
            type="button"
            onClick={() => onOpenIndexWizard(selectedTableId)}
            title="Open Composite Index Wizard"
            style={{ color: theme.chromeText }}
            className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium opacity-85 hover:opacity-100 hover:bg-slate-500/15 rounded transition-colors whitespace-nowrap"
          >
            <Layers className="w-3.5 h-3.5" style={{ color: theme.chromeActiveText }} />
            Index Wizard
          </button>
        )}

        <button
          type="button"
          onClick={onOpenExportModal}
          aria-label="Export ERD diagram"
          title="Export high-resolution PNG or vector SVG"
          style={{ color: theme.chromeText }}
          className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium opacity-85 hover:opacity-100 hover:bg-slate-500/15 rounded transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Diagram
        </button>

        <span
          className="w-px h-5"
          style={{ backgroundColor: theme.chromeDivider }}
          aria-hidden="true"
        />

        {/* ERD Canvas Theme Switcher */}
        <div className="relative" ref={themeMenuRef}>
          <button
            type="button"
            aria-label="Switch ERD canvas theme"
            aria-haspopup="menu"
            aria-expanded={themeMenuOpen}
            onClick={() => setThemeMenuOpen((o) => !o)}
            style={{
              color: theme.chromeText,
              backgroundColor: themeMenuOpen ? theme.chromeActiveBg : 'transparent',
            }}
            className="flex items-center gap-1.5 px-2 py-1.5 text-xs font-medium rounded hover:bg-slate-500/15 transition-colors whitespace-nowrap"
          >
            <Palette className="w-3.5 h-3.5" style={{ color: theme.chromeActiveText }} />
            <span>{theme.shortName}</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {themeMenuOpen && (
            <div
              role="menu"
              aria-label="ERD canvas themes"
              style={{
                backgroundColor: theme.chromeBg,
                borderColor: theme.chromeBorder,
              }}
              className="absolute right-0 top-full mt-2 w-64 rounded-lg border shadow-2xl p-1.5 z-40 backdrop-blur-md"
            >
              <div
                className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: theme.chromeDim }}
              >
                Canvas Theme
              </div>
              <div className="flex flex-col gap-0.5 mt-0.5">
                {ERD_CANVAS_THEMES.map((opt) => {
                  const selected = opt.id === themeId;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      onClick={() => {
                        setThemeId(opt.id);
                        setThemeMenuOpen(false);
                      }}
                      style={{
                        backgroundColor: selected ? theme.chromeActiveBg : 'transparent',
                        borderColor: selected ? theme.chromeActiveText : 'transparent',
                      }}
                      className="w-full text-left flex items-center gap-2.5 px-2 py-2 rounded-md border hover:bg-slate-500/15 transition-colors"
                    >
                      <span
                        className="flex h-6 w-9 shrink-0 rounded overflow-hidden border"
                        style={{ borderColor: theme.chromeBorder }}
                        aria-hidden="true"
                      >
                        <span className="flex-1" style={{ backgroundColor: opt.swatches[0] }} />
                        <span className="flex-1" style={{ backgroundColor: opt.swatches[1] }} />
                        <span className="w-2.5" style={{ backgroundColor: opt.swatches[2] }} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-xs font-semibold leading-tight"
                          style={{ color: theme.chromeText }}
                        >
                          {opt.name}
                        </div>
                        <div
                          className="text-[10px] truncate mt-0.5"
                          style={{ color: theme.chromeMuted }}
                        >
                          {opt.description}
                        </div>
                      </div>
                      {selected && (
                        <Check
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: theme.chromeActiveText }}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Link mode helper banner */}
      {linkMode && (
        <div className="absolute top-14 left-3 z-20 flex items-center gap-2 bg-[#1D2432] border border-[#F59E0B]/50 text-[#FDE68A] px-3 py-1.5 rounded-md text-xs shadow-lg">
          <span>
            {pendingSource
              ? `Now click the referenced PK column (from ${tableById.get(pendingSource.tableId)?.name}.${pendingSource.columnName})`
              : 'Click a Foreign Key (source) column first'}
          </span>
          <button
            type="button"
            onClick={() => {
              setLinkMode(false);
              setPendingSource(null);
            }}
            aria-label="Cancel relationship link mode"
            className="text-[#94A0B8] hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Interactive Draggable Minimap (bottom-left) */}
      {showMinimap && minimapMetrics && schema.tables.length > 0 && (
        <div
          aria-label="ERD minimap"
          data-testid="erd-minimap"
          style={{ backgroundColor: theme.chromeBg, borderColor: theme.chromeBorder }}
          className="absolute bottom-3 left-3 z-20 border rounded-md p-1.5 shadow-xl select-none backdrop-blur-[2px]"
        >
          <div
            className="flex items-center justify-between gap-2 px-0.5 pb-1 text-[10px]"
            style={{ color: theme.chromeMuted }}
          >
            <span className="font-medium tracking-wide" style={{ color: theme.chromeText }}>
              Map · {schema.tables.length} {schema.tables.length === 1 ? 'table' : 'tables'}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleFitView}
                title="Fit all tables into view"
                style={{ color: theme.chromeMuted }}
                className="rounded px-1.5 py-0.5 text-[9.5px] font-medium hover:bg-slate-500/15 transition-colors"
              >
                Fit
              </button>
              <button
                type="button"
                onClick={() => setShowMinimap(false)}
                aria-label="Hide minimap"
                title="Hide minimap"
                style={{ color: theme.chromeDim }}
                className="rounded p-0.5 hover:bg-slate-500/15 transition-colors"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          </div>
          <svg
            width={minimapMetrics.MAP_W}
            height={minimapMetrics.MAP_H}
            onPointerDown={handleMinimapPointerDown}
            onPointerMove={handleMinimapPointerMove}
            onPointerUp={handleMinimapPointerUp}
            onPointerCancel={handleMinimapPointerUp}
            onDoubleClick={handleFitView}
            style={{ backgroundColor: theme.minimapBg, borderColor: theme.minimapBorder }}
            className="block rounded border cursor-grab active:cursor-grabbing touch-none"
          >
            {groups.map((g) => (
              <rect
                key={g.id}
                x={g.x * minimapMetrics.scale + minimapMetrics.ox}
                y={g.y * minimapMetrics.scale + minimapMetrics.oy}
                width={Math.max(4, g.width * minimapMetrics.scale)}
                height={Math.max(4, g.height * minimapMetrics.scale)}
                fill={g.color}
                fillOpacity={0.14}
                stroke={g.color}
                strokeOpacity={0.5}
                strokeWidth={0.75}
                rx={1.5}
              >
                <title>Group: {g.name}</title>
              </rect>
            ))}
            {schema.foreignKeys.map((fk) => {
              const s = tableById.get(fk.sourceTableId);
              const t = tableById.get(fk.targetTableId);
              if (!s || !t) return null;
              const active =
                selectedFkId === fk.id ||
                selectedTableId === fk.sourceTableId ||
                selectedTableId === fk.targetTableId;
              return (
                <line
                  key={fk.id}
                  x1={(s.x + TABLE_CARD_WIDTH / 2) * minimapMetrics.scale + minimapMetrics.ox}
                  y1={(s.y + 40) * minimapMetrics.scale + minimapMetrics.oy}
                  x2={(t.x + TABLE_CARD_WIDTH / 2) * minimapMetrics.scale + minimapMetrics.ox}
                  y2={(t.y + 40) * minimapMetrics.scale + minimapMetrics.oy}
                  stroke={active ? theme.minimapFkActive : theme.minimapFk}
                  strokeWidth={active ? 1.25 : 0.75}
                  strokeOpacity={active ? 0.95 : 0.75}
                />
              );
            })}
            {schema.tables.map((t) => (
              <rect
                key={t.id}
                x={t.x * minimapMetrics.scale + minimapMetrics.ox}
                y={t.y * minimapMetrics.scale + minimapMetrics.oy}
                width={Math.max(6, TABLE_CARD_WIDTH * minimapMetrics.scale)}
                height={Math.max(5, getTableHeight(t) * minimapMetrics.scale)}
                fill={
                  selectedTableId === t.id
                    ? theme.minimapSelectedFill
                    : t.color || theme.minimapTableFallback
                }
                fillOpacity={selectedTableId === t.id ? 0.95 : 0.65}
                stroke={selectedTableId === t.id ? theme.minimapSelectedStroke : 'none'}
                strokeWidth={0.75}
                rx={1.25}
              >
                <title>
                  {t.name} ({t.columns.length} cols)
                </title>
              </rect>
            ))}
            <rect
              data-testid="minimap-viewport"
              x={minimapMetrics.vx}
              y={minimapMetrics.vy}
              width={Math.max(10, minimapMetrics.vw)}
              height={Math.max(10, minimapMetrics.vh)}
              fill={theme.minimapViewportFill}
              stroke={theme.minimapViewportStroke}
              strokeWidth={1.25}
              rx={1.5}
            />
          </svg>
          <div
            className="pt-1 px-0.5 flex items-center justify-between text-[9px]"
            style={{ color: theme.chromeDim }}
          >
            <span>Drag to pan · 2× click to fit</span>
            <span className="font-mono tabular-nums">{Math.round(zoom * 100)}%</span>
          </div>
        </div>
      )}

      {/* Zoom & minimap controls */}
      <div
        style={{ backgroundColor: theme.chromeBg, borderColor: theme.chromeBorder }}
        className="absolute bottom-3 right-3 z-20 flex items-center gap-1 border rounded-md p-1 shadow-lg backdrop-blur-[2px]"
      >
        <button
          type="button"
          onClick={() => setShowMinimap((s) => !s)}
          aria-label="Toggle minimap"
          title="Toggle minimap"
          style={
            showMinimap
              ? { color: theme.chromeActiveText, backgroundColor: theme.chromeActiveBg }
              : { color: theme.chromeMuted }
          }
          className="p-1.5 rounded hover:bg-slate-500/15 transition-colors"
        >
          <MapIcon className="w-3.5 h-3.5" />
        </button>
        <span
          className="w-px h-4"
          style={{ backgroundColor: theme.chromeDivider }}
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))))}
          aria-label="Zoom out"
          style={{ color: theme.chromeMuted }}
          className="p-1.5 hover:bg-slate-500/15 rounded transition-colors"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span
          className="font-mono text-[11px] w-11 text-center tabular-nums"
          style={{ color: theme.chromeText }}
        >
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))}
          aria-label="Zoom in"
          style={{ color: theme.chromeMuted }}
          className="p-1.5 hover:bg-slate-500/15 rounded transition-colors"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <span
          className="w-px h-4"
          style={{ backgroundColor: theme.chromeDivider }}
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={handleFitView}
          aria-label="Fit diagram to view"
          title="Fit all tables to view"
          style={{ color: theme.chromeMuted }}
          className="p-1.5 hover:bg-white/10 rounded transition-colors"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Interactive ERD surface */}
      <div
        ref={viewportRef}
        data-testid="erd-canvas"
        style={theme.canvasStyle}
        className="flex-1 overflow-hidden cursor-grab active:cursor-grabbing relative transition-colors duration-200"
        onMouseDown={startPan}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onWheel={handleWheel}
      >
        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
          className="absolute inset-0 will-change-transform"
        >
          {/* Domain Group Frames layer (behind connectors & cards) */}
          {groups.map((g) => (
            <div
              key={g.id}
              data-group-frame="true"
              style={{
                left: g.x,
                top: g.y,
                width: g.width,
                height: g.height,
                borderColor: `${g.color}70`,
                backgroundColor: `${g.color}${theme.groupFillAlpha}`,
              }}
              className="absolute rounded-xl border border-dashed select-none group/grp"
            >
              <div
                onMouseDown={(e) => startGroupDrag(e, g)}
                className="px-2.5 py-1.5 flex items-center justify-between gap-2 cursor-move"
              >
                {editingGroupId === g.id ? (
                  <input
                    type="text"
                    autoFocus
                    value={groupNameDraft}
                    onMouseDown={(e) => e.stopPropagation()}
                    onChange={(e) => setGroupNameDraft(e.target.value)}
                    onBlur={() => {
                      const next = groupNameDraft.trim() || g.name;
                      onUpdateGroup(g.id, { name: next }, true);
                      setEditingGroupId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const next = groupNameDraft.trim() || g.name;
                        onUpdateGroup(g.id, { name: next }, true);
                        setEditingGroupId(null);
                      }
                      if (e.key === 'Escape') setEditingGroupId(null);
                    }}
                    style={{
                      backgroundColor: theme.groupLabelBg,
                      color: theme.groupLabelText,
                      borderColor: theme.cardSelectedBorder,
                    }}
                    className="border rounded px-1.5 py-0.5 text-[11px] font-semibold outline-none w-40"
                  />
                ) : (
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setEditingGroupId(g.id);
                      setGroupNameDraft(g.name);
                    }}
                    title="Double-click to rename group"
                    className="px-2 py-0.5 rounded border text-[11px] font-semibold"
                    style={{
                      borderColor: `${g.color}70`,
                      backgroundColor: theme.groupLabelBg,
                      color: theme.groupLabelText,
                    }}
                  >
                    {g.name}
                  </button>
                )}

                <div className="flex items-center gap-1 opacity-0 group-hover/grp:opacity-100 focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    aria-label={`Change color for group ${g.name}`}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      const idx = GROUP_COLORS.indexOf(g.color);
                      const nextColor = GROUP_COLORS[(idx + 1) % GROUP_COLORS.length];
                      onUpdateGroup(g.id, { color: nextColor }, true);
                    }}
                    className="w-3.5 h-3.5 rounded-full border border-white/40"
                    style={{ backgroundColor: g.color }}
                  />
                  <button
                    type="button"
                    aria-label={`Delete group ${g.name}`}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteGroup(g.id);
                    }}
                    className="p-0.5 text-[#94A0B8] hover:text-[#EF4444] rounded bg-[#11151E]/90"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Resize handle */}
              <div
                aria-label={`Resize group ${g.name}`}
                onMouseDown={(e) => startGroupResize(e, g)}
                className="absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize"
                style={{
                  borderRight: `2px solid ${g.color}80`,
                  borderBottom: `2px solid ${g.color}80`,
                  borderBottomRightRadius: 10,
                }}
              />
            </div>
          ))}

          {/* SVG Connectors layer */}
          <svg
            className="absolute top-0 left-0 overflow-visible pointer-events-auto"
            width={1}
            height={1}
            aria-label="Entity relationships"
          >
            {schema.foreignKeys.map(renderFkCurve)}
          </svg>

          {/* Table Cards */}
          {schema.tables.map((table) => {
            const isSelected = selectedTableId === table.id;
            const fkCols = fkColumnsByTable.get(table.id);
            const accentColor = table.color || '#3B82F6';

            return (
              <div
                key={table.id}
                data-table-card="true"
                data-testid={`erd-table-${table.name}`}
                style={{
                  left: table.x,
                  top: table.y,
                  width: TABLE_CARD_WIDTH,
                  backgroundColor: theme.cardBg,
                  borderColor: isSelected ? theme.cardSelectedBorder : theme.cardBorder,
                  boxShadow: isSelected ? theme.cardSelectedShadow : theme.cardShadow,
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectTable(table.id);
                }}
                className={`absolute rounded-lg border select-none transition-shadow ${
                  isSelected ? 'z-10' : ''
                }`}
              >
                <div
                  onMouseDown={(e) => startTableDrag(e, table)}
                  style={{
                    backgroundColor: theme.cardHeaderBg,
                    borderBottomColor: theme.cardDivider,
                  }}
                  className="h-[38px] px-3 flex items-center justify-between gap-2 rounded-t-[7px] border-b cursor-move group"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2 h-2 rounded-sm shrink-0"
                      style={{ backgroundColor: accentColor }}
                      aria-hidden="true"
                    />
                    <span
                      className="font-mono text-[12.5px] font-semibold truncate"
                      style={{ color: theme.cardTitle }}
                    >
                      {table.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                    <button
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDuplicateTable(table.id);
                      }}
                      aria-label={`Duplicate table ${table.name}`}
                      title="Duplicate table"
                      style={{ color: theme.cardActionText }}
                      className="p-1 hover:opacity-100 rounded hover:bg-black/15"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteTable(table.id);
                      }}
                      aria-label={`Delete table ${table.name}`}
                      title="Delete table"
                      style={{ color: theme.cardActionText }}
                      className="p-1 hover:text-[#EF4444] rounded hover:bg-black/15"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="py-1">
                  {table.columns.map((col) => {
                    const isFk = fkCols?.has(col.name) ?? false;
                    const isColSelected =
                      selectedTableId === table.id && selectedColumnId === col.id;
                    const isPendingSource =
                      pendingSource?.tableId === table.id &&
                      pendingSource.columnName === col.name;

                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={(e) => handleColumnClick(e, table, col.id, col.name)}
                        style={
                          isPendingSource
                            ? undefined
                            : isColSelected
                              ? {
                                  backgroundColor: theme.colSelectedBg,
                                  color: theme.colSelectedText,
                                }
                              : { color: theme.colText }
                        }
                        className={`w-full h-[28px] px-3 flex items-center justify-between gap-2 text-left transition-colors ${
                          isPendingSource
                            ? 'bg-[#F59E0B]/25 text-[#FDE68A]'
                            : linkMode
                              ? 'hover:bg-[#F59E0B]/15'
                              : 'hover:brightness-95'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {col.primaryKey ? (
                            <KeyRound
                              className="w-3 h-3 shrink-0"
                              style={{ color: theme.pkIcon }}
                            />
                          ) : isFk ? (
                            <Link2
                              className="w-3 h-3 shrink-0"
                              style={{ color: theme.fkIcon }}
                            />
                          ) : (
                            <span className="w-3 shrink-0" aria-hidden="true" />
                          )}
                          <span
                            className={`font-mono text-[11.5px] truncate ${
                              col.primaryKey ? 'font-semibold' : ''
                            }`}
                            style={col.primaryKey ? { color: theme.colPkText } : undefined}
                          >
                            {col.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10.5px]">
                          <span style={{ color: theme.colType }}>
                            {col.type}
                            {col.length ? `(${col.length})` : ''}
                          </span>
                          {col.notNull && !col.primaryKey && (
                            <span
                              className="text-[9.5px]"
                              style={{ color: theme.nnText }}
                              title="NOT NULL"
                            >
                              NN
                            </span>
                          )}
                          {col.unique && !col.primaryKey && (
                            <span
                              className="text-[9.5px]"
                              style={{ color: theme.uqText }}
                              title="UNIQUE"
                            >
                              UQ
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                  {table.columns.length === 0 && (
                    <div
                      className="px-3 py-2 text-[11px] italic"
                      style={{ color: theme.colType }}
                    >
                      No columns yet
                    </div>
                  )}
                </div>

                {(table.indexes.length > 0 || table.uniqueConstraints.length > 0) && (
                  <div
                    style={{
                      borderTopColor: theme.cardDivider,
                      color: theme.colType,
                    }}
                    className="px-3 py-1.5 border-t text-[10px] font-mono flex items-center gap-2"
                  >
                    {table.indexes.length > 0 && <span>{table.indexes.length} idx</span>}
                    {table.uniqueConstraints.length > 0 && (
                      <span>· {table.uniqueConstraints.length} uq</span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {schema.tables.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div
              style={{ backgroundColor: theme.emptyBg, borderColor: theme.emptyBorder }}
              className="pointer-events-auto text-center max-w-xs p-6 rounded-lg border shadow-lg"
            >
              <p className="text-sm font-semibold" style={{ color: theme.emptyTitle }}>
                No tables in schema
              </p>
              <p className="text-xs mt-1" style={{ color: theme.emptyText }}>
                Create a table visually or import an existing CREATE TABLE SQL script.
              </p>
              <button
                type="button"
                onClick={onAddTable}
                style={{ backgroundColor: theme.primaryBtnBg, color: theme.primaryBtnText }}
                className="mt-4 px-3.5 py-2 text-xs font-medium hover:brightness-110 rounded transition-all"
              >
                Create First Table
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
