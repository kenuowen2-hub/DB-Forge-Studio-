import type { CanonicalSchema, SchemaTable } from '../types/schema';

export const ERD_CARD_WIDTH = 264;
const HEADER_HEIGHT = 38;
const ROW_HEIGHT = 28;
const BODY_TOP_PAD = 4;

export type ErdExportTheme = 'dark' | 'light' | 'transparent';

export interface ErdExportOptions {
  theme?: ErdExportTheme;
  showGrid?: boolean;
  showGroups?: boolean;
  showCardinality?: boolean;
  showColumnTypes?: boolean;
  showHeader?: boolean;
  padding?: number;
}

export const DEFAULT_ERD_EXPORT_OPTIONS: Required<ErdExportOptions> = {
  theme: 'dark',
  showGrid: true,
  showGroups: true,
  showCardinality: true,
  showColumnTypes: true,
  showHeader: true,
  padding: 56,
};

interface Palette {
  bg: string | null;
  gridDot: string;
  titleText: string;
  metaText: string;
  cardBg: string;
  cardHeaderBg: string;
  cardBorder: string;
  divider: string;
  colText: string;
  colPkText: string;
  typeText: string;
  fkLine: string;
  badgeBg: string;
  badgeStroke: string;
  badgeText: string;
  groupLabelBg: string;
  groupLabelText: string;
  pkBadge: string;
  fkBadge: string;
}

function getPalette(theme: ErdExportTheme): Palette {
  if (theme === 'light') {
    return {
      bg: '#F8FAFC',
      gridDot: '#CBD5E1',
      titleText: '#0F172A',
      metaText: '#64748B',
      cardBg: '#FFFFFF',
      cardHeaderBg: '#F1F5F9',
      cardBorder: '#CBD5E1',
      divider: '#E2E8F0',
      colText: '#334155',
      colPkText: '#0F172A',
      typeText: '#64748B',
      fkLine: '#2563EB',
      badgeBg: '#EFF6FF',
      badgeStroke: '#3B82F6',
      badgeText: '#1D4ED8',
      groupLabelBg: '#FFFFFF',
      groupLabelText: '#0F172A',
      pkBadge: '#059669',
      fkBadge: '#D97706',
    };
  }
  return {
    bg: theme === 'transparent' ? null : '#0B0E14',
    gridDot: '#1E2536',
    titleText: '#E6EAF2',
    metaText: '#68758E',
    cardBg: '#161B26',
    cardHeaderBg: '#1C2230',
    cardBorder: '#2B3448',
    divider: '#252C3D',
    colText: '#D8DEE9',
    colPkText: '#E6EAF2',
    typeText: '#68758E',
    fkLine: '#60A5FA',
    badgeBg: '#1D2940',
    badgeStroke: '#3B82F6',
    badgeText: '#93C5FD',
    groupLabelBg: '#11151E',
    groupLabelText: '#E6EAF2',
    pkBadge: '#10B981',
    fkBadge: '#F59E0B',
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getTableHeight(table: SchemaTable): number {
  const rowsH = Math.max(1, table.columns.length) * ROW_HEIGHT;
  const footerH =
    table.indexes.length > 0 || table.uniqueConstraints.length > 0 ? 24 : 0;
  return HEADER_HEIGHT + BODY_TOP_PAD + rowsH + 6 + footerH;
}

function getColumnAnchorY(table: SchemaTable, colName: string): number {
  const idx = table.columns.findIndex((c) => c.name === colName);
  const safeIdx = idx === -1 ? 0 : idx;
  return table.y + HEADER_HEIGHT + BODY_TOP_PAD + safeIdx * ROW_HEIGHT + ROW_HEIGHT / 2;
}

export interface CompiledSvgDiagram {
  svg: string;
  width: number;
  height: number;
  theme: ErdExportTheme;
}

/**
 * Generates a standalone SVG representation of the entire ERD canvas
 * including domain groups, foreign key curves with cardinality badges, and table cards.
 */
export function compileSchemaSvg(
  schema: CanonicalSchema,
  projectName = 'DBForge Schema',
  rawOptions?: ErdExportOptions
): CompiledSvgDiagram {
  const opts = { ...DEFAULT_ERD_EXPORT_OPTIONS, ...rawOptions };
  const palette = getPalette(opts.theme);
  const padding = Math.max(16, Math.min(160, Math.round(opts.padding)));
  const groups = opts.showGroups ? schema.groups ?? [] : [];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const g of groups) {
    minX = Math.min(minX, g.x);
    minY = Math.min(minY, g.y);
    maxX = Math.max(maxX, g.x + g.width);
    maxY = Math.max(maxY, g.y + g.height);
  }
  for (const t of schema.tables) {
    minX = Math.min(minX, t.x);
    minY = Math.min(minY, t.y);
    maxX = Math.max(maxX, t.x + ERD_CARD_WIDTH);
    maxY = Math.max(maxY, t.y + getTableHeight(t));
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 640;
    maxY = 360;
  }

  const headerOffset = opts.showHeader ? 28 : 0;
  const width = Math.max(480, Math.round(maxX - minX + padding * 2));
  const height = Math.max(300, Math.round(maxY - minY + padding * 2 + headerOffset));
  const ox = padding - minX;
  const oy = padding + (opts.showHeader ? 24 : 0) - minY;

  const tableById = new Map(schema.tables.map((t) => [t.id, t]));
  const fkColsByTable = new Map<string, Set<string>>();
  for (const fk of schema.foreignKeys) {
    if (!fkColsByTable.has(fk.sourceTableId)) fkColsByTable.set(fk.sourceTableId, new Set());
    fkColsByTable.get(fk.sourceTableId)!.add(fk.sourceColumn);
  }

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace">`
  );

  if (palette.bg) {
    parts.push(`<rect width="${width}" height="${height}" fill="${palette.bg}"/>`);
  }

  if (opts.showGrid && opts.theme !== 'transparent') {
    parts.push(
      `<defs><pattern id="dotGrid" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="${palette.gridDot}"/></pattern></defs>`
    );
    parts.push(`<rect width="${width}" height="${height}" fill="url(#dotGrid)"/>`);
  }

  // Header metadata
  if (opts.showHeader) {
    parts.push(
      `<text x="20" y="28" fill="${palette.titleText}" font-size="13" font-weight="600" font-family="system-ui, -apple-system, sans-serif">${escapeXml(projectName)}</text>`
    );
    parts.push(
      `<text x="${width - 20}" y="28" text-anchor="end" fill="${palette.metaText}" font-size="10.5">${schema.tables.length} tables · ${schema.foreignKeys.length} relations</text>`
    );
  }

  // Domain Groups
  for (const g of groups) {
    const gx = g.x + ox;
    const gy = g.y + oy;
    parts.push(`<g>`);
    parts.push(
      `<rect x="${gx}" y="${gy}" width="${g.width}" height="${g.height}" rx="10" fill="${escapeXml(g.color)}" fill-opacity="${opts.theme === 'light' ? '0.07' : '0.06'}" stroke="${escapeXml(g.color)}" stroke-opacity="0.5" stroke-width="1.25" stroke-dasharray="6 4"/>`
    );
    parts.push(
      `<rect x="${gx + 10}" y="${gy + 8}" width="${Math.max(60, g.name.length * 7.2 + 16)}" height="20" rx="4" fill="${palette.groupLabelBg}" stroke="${escapeXml(g.color)}" stroke-opacity="0.5" stroke-width="1"/>`
    );
    parts.push(
      `<text x="${gx + 18}" y="${gy + 21.5}" fill="${palette.groupLabelText}" font-size="10.5" font-weight="600" font-family="system-ui, -apple-system, sans-serif">${escapeXml(g.name)}</text>`
    );
    parts.push(`</g>`);
  }

  // FK curves
  for (const fk of schema.foreignKeys) {
    const src = tableById.get(fk.sourceTableId);
    const tgt = tableById.get(fk.targetTableId);
    if (!src || !tgt) continue;

    const sy = getColumnAnchorY(src, fk.sourceColumn) + oy;
    const ty = getColumnAnchorY(tgt, fk.targetColumn) + oy;
    const sx0 = src.x + ox;
    const tx0 = tgt.x + ox;
    const srcCenter = sx0 + ERD_CARD_WIDTH / 2;
    const tgtCenter = tx0 + ERD_CARD_WIDTH / 2;

    let sx: number;
    let tx: number;
    let c1x: number;
    let c2x: number;

    if (sx0 + ERD_CARD_WIDTH < tx0) {
      sx = sx0 + ERD_CARD_WIDTH;
      tx = tx0;
      const offset = Math.max(48, Math.abs(tx - sx) * 0.48);
      c1x = sx + offset;
      c2x = tx - offset;
    } else if (tx0 + ERD_CARD_WIDTH < sx0) {
      sx = sx0;
      tx = tx0 + ERD_CARD_WIDTH;
      const offset = Math.max(48, Math.abs(sx - tx) * 0.48);
      c1x = sx - offset;
      c2x = tx + offset;
    } else if (srcCenter <= tgtCenter) {
      sx = sx0 + ERD_CARD_WIDTH;
      tx = tx0 + ERD_CARD_WIDTH;
      const bulge = Math.max(64, Math.abs(sy - ty) * 0.25);
      c1x = sx + bulge;
      c2x = tx + bulge;
    } else {
      sx = sx0;
      tx = tx0;
      const bulge = Math.max(64, Math.abs(sy - ty) * 0.25);
      c1x = sx - bulge;
      c2x = tx - bulge;
    }

    const d = `M ${sx} ${sy} C ${c1x} ${sy}, ${c2x} ${ty}, ${tx} ${ty}`;
    const midX = (sx + 3 * c1x + 3 * c2x + tx) / 8;
    const midY = (sy + 3 * sy + 3 * ty + ty) / 8;
    const dash = fk.cardinality === 'N:M' ? ' stroke-dasharray="5 3"' : '';
    const dotFill = palette.bg ?? '#0B0E14';

    parts.push(`<g>`);
    parts.push(`<path d="${d}" fill="none" stroke="${palette.fkLine}" stroke-width="1.5"${dash}/>`);
    parts.push(`<circle cx="${sx}" cy="${sy}" r="3.5" fill="${dotFill}" stroke="${palette.fkLine}" stroke-width="1.75"/>`);
    parts.push(`<circle cx="${tx}" cy="${ty}" r="3.5" fill="${palette.fkLine}"/>`);
    if (opts.showCardinality) {
      parts.push(`<rect x="${midX - 14}" y="${midY - 9}" width="28" height="18" rx="4" fill="${palette.badgeBg}" stroke="${palette.badgeStroke}" stroke-width="1"/>`);
      parts.push(`<text x="${midX}" y="${midY + 3.5}" text-anchor="middle" fill="${palette.badgeText}" font-size="9.5" font-weight="600">${escapeXml(fk.cardinality)}</text>`);
    }
    parts.push(`</g>`);
  }

  // Table Cards
  for (const t of schema.tables) {
    const tx = t.x + ox;
    const ty = t.y + oy;
    const th = getTableHeight(t);
    const accent = escapeXml(t.color || '#3B82F6');
    const fkCols = fkColsByTable.get(t.id);

    parts.push(`<g>`);
    parts.push(
      `<rect x="${tx}" y="${ty}" width="${ERD_CARD_WIDTH}" height="${th}" rx="8" fill="${palette.cardBg}" stroke="${palette.cardBorder}" stroke-width="1.25"/>`
    );
    parts.push(
      `<path d="M ${tx + 8} ${ty} H ${tx + ERD_CARD_WIDTH - 8} Q ${tx + ERD_CARD_WIDTH} ${ty} ${tx + ERD_CARD_WIDTH} ${ty + 8} V ${ty + HEADER_HEIGHT} H ${tx} V ${ty + 8} Q ${tx} ${ty} ${tx + 8} ${ty} Z" fill="${palette.cardHeaderBg}"/>`
    );
    parts.push(`<line x1="${tx}" y1="${ty + HEADER_HEIGHT}" x2="${tx + ERD_CARD_WIDTH}" y2="${ty + HEADER_HEIGHT}" stroke="${palette.divider}" stroke-width="1"/>`);
    parts.push(`<rect x="${tx + 12}" y="${ty + 15}" width="8" height="8" rx="2" fill="${accent}"/>`);
    parts.push(`<text x="${tx + 28}" y="${ty + 23}" fill="${palette.titleText}" font-size="12.5" font-weight="600">${escapeXml(t.name)}</text>`);

    t.columns.forEach((col, i) => {
      const cy = ty + HEADER_HEIGHT + BODY_TOP_PAD + i * ROW_HEIGHT + 18;
      const isFk = fkCols?.has(col.name) ?? false;
      const badge = col.primaryKey ? 'PK' : isFk ? 'FK' : '';
      const badgeColor = col.primaryKey ? palette.pkBadge : palette.fkBadge;
      if (badge) {
        parts.push(`<text x="${tx + 12}" y="${cy}" fill="${badgeColor}" font-size="9" font-weight="700">${badge}</text>`);
      }
      parts.push(
        `<text x="${tx + 32}" y="${cy}" fill="${col.primaryKey ? palette.colPkText : palette.colText}" font-size="11" font-weight="${col.primaryKey ? '600' : '400'}">${escapeXml(col.name)}</text>`
      );
      if (opts.showColumnTypes) {
        const typeLabel = `${col.type}${col.length ? `(${col.length})` : ''}`;
        const tags = `${!col.primaryKey && col.notNull ? ' NN' : ''}${!col.primaryKey && col.unique ? ' UQ' : ''}`;
        parts.push(
          `<text x="${tx + ERD_CARD_WIDTH - 12}" y="${cy}" text-anchor="end" fill="${palette.typeText}" font-size="10">${escapeXml(typeLabel + tags)}</text>`
        );
      }
    });

    if (t.indexes.length > 0 || t.uniqueConstraints.length > 0) {
      const fy = ty + th - 24;
      parts.push(`<line x1="${tx}" y1="${fy}" x2="${tx + ERD_CARD_WIDTH}" y2="${fy}" stroke="${palette.divider}" stroke-width="1"/>`);
      const footerParts: string[] = [];
      if (t.indexes.length > 0) footerParts.push(`${t.indexes.length} idx`);
      if (t.uniqueConstraints.length > 0) footerParts.push(`${t.uniqueConstraints.length} uq`);
      parts.push(`<text x="${tx + 12}" y="${fy + 15}" fill="${palette.typeText}" font-size="9.5">${footerParts.join(' · ')}</text>`);
    }

    parts.push(`</g>`);
  }

  parts.push(`</svg>`);
  return { svg: parts.join('\n'), width, height, theme: opts.theme };
}

/**
 * Browser helper: rasterizes an SVG string into a crisp high-res PNG Blob for download.
 * Safely clamps extreme canvas dimensions to prevent browser memory exhaustion.
 */
export function computePngDimensions(
  diagram: Pick<CompiledSvgDiagram, 'width' | 'height'>,
  scale = 2
): { width: number; height: number; effectiveScale: number } {
  const MAX_DIM = 8192;
  const maxScale = Math.min(scale, MAX_DIM / Math.max(1, diagram.width), MAX_DIM / Math.max(1, diagram.height));
  const effectiveScale = Math.max(0.25, Math.floor(maxScale * 100) / 100);
  return {
    width: Math.min(MAX_DIM, Math.round(diagram.width * effectiveScale)),
    height: Math.min(MAX_DIM, Math.round(diagram.height * effectiveScale)),
    effectiveScale,
  };
}

export async function rasterizeSvgToPngBlob(
  diagram: CompiledSvgDiagram,
  scale = 2
): Promise<Blob> {
  const svgBlob = new Blob([diagram.svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to rasterize ERD diagram to PNG.'));
      image.src = url;
    });

    const dims = computePngDimensions(diagram, scale);
    const canvas = document.createElement('canvas');
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.scale(dims.effectiveScale, dims.effectiveScale);
    if (diagram.theme === 'dark') {
      ctx.fillStyle = '#0B0E14';
      ctx.fillRect(0, 0, diagram.width, diagram.height);
    } else if (diagram.theme === 'light') {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, diagram.width, diagram.height);
    }
    ctx.drawImage(img, 0, 0);

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG export failed.'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
