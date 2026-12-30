import type React from 'react';

export type ErdCanvasThemeId = 'midnight' | 'blueprint' | 'cyber' | 'paper';

export interface ErdCanvasTheme {
  id: ErdCanvasThemeId;
  name: string;
  shortName: string;
  description: string;
  swatches: [string, string, string];
  canvasBg: string;
  canvasStyle: React.CSSProperties;
  // Floating chrome (toolbar, minimap wrapper, zoom bar, banners)
  chromeBg: string;
  chromeBorder: string;
  chromeText: string;
  chromeMuted: string;
  chromeDim: string;
  chromeHoverBg: string;
  chromeDivider: string;
  chromeActiveBg: string;
  chromeActiveText: string;
  primaryBtnBg: string;
  primaryBtnHover: string;
  primaryBtnText: string;
  // Minimap inner SVG
  minimapBg: string;
  minimapBorder: string;
  minimapFk: string;
  minimapFkActive: string;
  minimapTableFallback: string;
  minimapSelectedFill: string;
  minimapSelectedStroke: string;
  minimapViewportFill: string;
  minimapViewportStroke: string;
  // Table cards
  cardBg: string;
  cardHeaderBg: string;
  cardBorder: string;
  cardHoverBorder: string;
  cardSelectedBorder: string;
  cardShadow: string;
  cardSelectedShadow: string;
  cardDivider: string;
  cardTitle: string;
  cardActionText: string;
  cardActionHoverBg: string;
  colText: string;
  colPkText: string;
  colType: string;
  colRowHover: string;
  colSelectedBg: string;
  colSelectedText: string;
  pkIcon: string;
  fkIcon: string;
  nnText: string;
  uqText: string;
  // FK Connectors
  fkStroke: string;
  fkHighlightStroke: string;
  fkSelectedStroke: string;
  fkDotFill: string;
  fkBadgeBg: string;
  fkBadgeBorder: string;
  fkBadgeText: string;
  fkActiveBadgeBg: string;
  fkActiveBadgeBorder: string;
  fkActiveBadgeText: string;
  fkGlowFilter?: string;
  // Group frames
  groupLabelBg: string;
  groupLabelText: string;
  groupFillAlpha: string;
  // Empty state
  emptyBg: string;
  emptyBorder: string;
  emptyTitle: string;
  emptyText: string;
}

export const ERD_CANVAS_THEMES: ErdCanvasTheme[] = [
  {
    id: 'midnight',
    name: 'Midnight Dark',
    shortName: 'Midnight',
    description: 'Studio dark dot grid with crisp slate surfaces',
    swatches: ['#0B0E14', '#161B26', '#3B82F6'],
    canvasBg: '#0B0E14',
    canvasStyle: {
      backgroundColor: '#0B0E14',
      backgroundImage: 'radial-gradient(rgba(148, 160, 184, 0.14) 1px, transparent 1px)',
      backgroundSize: '20px 20px',
    },
    chromeBg: 'rgba(17, 21, 30, 0.95)',
    chromeBorder: '#252C3D',
    chromeText: '#E6EAF2',
    chromeMuted: '#94A0B8',
    chromeDim: '#68758E',
    chromeHoverBg: '#1D2432',
    chromeDivider: '#252C3D',
    chromeActiveBg: 'rgba(59, 130, 246, 0.18)',
    chromeActiveText: '#60A5FA',
    primaryBtnBg: '#3B82F6',
    primaryBtnHover: '#2563EB',
    primaryBtnText: '#FFFFFF',
    minimapBg: '#0B0E14',
    minimapBorder: '#1E2536',
    minimapFk: '#475569',
    minimapFkActive: '#60A5FA',
    minimapTableFallback: '#64748B',
    minimapSelectedFill: '#3B82F6',
    minimapSelectedStroke: '#93C5FD',
    minimapViewportFill: 'rgba(59,130,246,0.12)',
    minimapViewportStroke: '#60A5FA',
    cardBg: '#161B26',
    cardHeaderBg: '#1C2230',
    cardBorder: '#2B3448',
    cardHoverBorder: '#3D4862',
    cardSelectedBorder: '#3B82F6',
    cardShadow: '0 6px 18px rgba(0, 0, 0, 0.35)',
    cardSelectedShadow: '0 0 0 1px rgba(59, 130, 246, 0.35), 0 12px 28px rgba(0, 0, 0, 0.45)',
    cardDivider: '#252C3D',
    cardTitle: '#E6EAF2',
    cardActionText: '#94A0B8',
    cardActionHoverBg: '#252C3D',
    colText: '#D8DEE9',
    colPkText: '#E6EAF2',
    colType: '#68758E',
    colRowHover: '#1D2432',
    colSelectedBg: 'rgba(59, 130, 246, 0.2)',
    colSelectedText: '#E6EAF2',
    pkIcon: '#10B981',
    fkIcon: '#F59E0B',
    nnText: '#94A0B8',
    uqText: '#38BDF8',
    fkStroke: '#475569',
    fkHighlightStroke: '#60A5FA',
    fkSelectedStroke: '#3B82F6',
    fkDotFill: '#0B0E14',
    fkBadgeBg: '#11151E',
    fkBadgeBorder: '#2E384D',
    fkBadgeText: '#94A0B8',
    fkActiveBadgeBg: '#1D2940',
    fkActiveBadgeBorder: '#3B82F6',
    fkActiveBadgeText: '#93C5FD',
    groupLabelBg: 'rgba(17, 21, 30, 0.95)',
    groupLabelText: '#E6EAF2',
    groupFillAlpha: '0D',
    emptyBg: '#11151E',
    emptyBorder: '#252C3D',
    emptyTitle: '#E6EAF2',
    emptyText: '#94A0B8',
  },
  {
    id: 'blueprint',
    name: 'Blueprint Grid',
    shortName: 'Blueprint',
    description: 'Engineering blueprint drafting board with dual grid lines',
    swatches: ['#092544', '#123A64', '#38BDF8'],
    canvasBg: '#092544',
    canvasStyle: {
      backgroundColor: '#092544',
      backgroundImage:
        'linear-gradient(rgba(125, 211, 252, 0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(125, 211, 252, 0.14) 1px, transparent 1px), linear-gradient(rgba(125, 211, 252, 0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(125, 211, 252, 0.06) 1px, transparent 1px)',
      backgroundSize: '100px 100px, 100px 100px, 20px 20px, 20px 20px',
    },
    chromeBg: 'rgba(8, 30, 56, 0.95)',
    chromeBorder: 'rgba(125, 211, 252, 0.32)',
    chromeText: '#E0F2FE',
    chromeMuted: '#93C5FD',
    chromeDim: '#60A5FA',
    chromeHoverBg: 'rgba(56, 189, 248, 0.16)',
    chromeDivider: 'rgba(125, 211, 252, 0.25)',
    chromeActiveBg: 'rgba(56, 189, 248, 0.22)',
    chromeActiveText: '#7DD3FC',
    primaryBtnBg: '#0284C7',
    primaryBtnHover: '#0369A1',
    primaryBtnText: '#F0F9FF',
    minimapBg: '#061B33',
    minimapBorder: 'rgba(125, 211, 252, 0.3)',
    minimapFk: 'rgba(125, 211, 252, 0.45)',
    minimapFkActive: '#BAE6FD',
    minimapTableFallback: '#38BDF8',
    minimapSelectedFill: '#38BDF8',
    minimapSelectedStroke: '#F0F9FF',
    minimapViewportFill: 'rgba(56, 189, 248, 0.14)',
    minimapViewportStroke: '#7DD3FC',
    cardBg: '#0E3158',
    cardHeaderBg: '#143F6E',
    cardBorder: 'rgba(125, 211, 252, 0.4)',
    cardHoverBorder: 'rgba(186, 230, 253, 0.72)',
    cardSelectedBorder: '#7DD3FC',
    cardShadow: '0 8px 20px rgba(2, 12, 27, 0.45)',
    cardSelectedShadow: '0 0 0 1px rgba(125, 211, 252, 0.65), 0 12px 28px rgba(2, 12, 27, 0.55)',
    cardDivider: 'rgba(125, 211, 252, 0.24)',
    cardTitle: '#F0F9FF',
    cardActionText: '#93C5FD',
    cardActionHoverBg: 'rgba(56, 189, 248, 0.2)',
    colText: '#DBEAFE',
    colPkText: '#F0F9FF',
    colType: '#7DD3FC',
    colRowHover: 'rgba(56, 189, 248, 0.12)',
    colSelectedBg: 'rgba(56, 189, 248, 0.24)',
    colSelectedText: '#F0F9FF',
    pkIcon: '#5EEAD4',
    fkIcon: '#FDE047',
    nnText: '#BAE6FD',
    uqText: '#7DD3FC',
    fkStroke: 'rgba(125, 211, 252, 0.52)',
    fkHighlightStroke: '#BAE6FD',
    fkSelectedStroke: '#F0F9FF',
    fkDotFill: '#092544',
    fkBadgeBg: '#081E38',
    fkBadgeBorder: 'rgba(125, 211, 252, 0.4)',
    fkBadgeText: '#BAE6FD',
    fkActiveBadgeBg: '#0C4A6E',
    fkActiveBadgeBorder: '#7DD3FC',
    fkActiveBadgeText: '#F0F9FF',
    groupLabelBg: 'rgba(8, 30, 56, 0.95)',
    groupLabelText: '#E0F2FE',
    groupFillAlpha: '14',
    emptyBg: '#0E3158',
    emptyBorder: 'rgba(125, 211, 252, 0.4)',
    emptyTitle: '#F0F9FF',
    emptyText: '#BAE6FD',
  },
  {
    id: 'cyber',
    name: 'Cyber Neon',
    shortName: 'Cyber Neon',
    description: 'High-contrast obsidian with glowing cyan & magenta accents',
    swatches: ['#070511', '#00F0FF', '#FF2E97'],
    canvasBg: '#070511',
    canvasStyle: {
      backgroundColor: '#070511',
      backgroundImage:
        'radial-gradient(circle at 50% 0%, rgba(255, 46, 151, 0.12), transparent 55%), radial-gradient(circle at 80% 100%, rgba(0, 240, 255, 0.09), transparent 50%), linear-gradient(rgba(0, 240, 255, 0.09) 1px, transparent 1px), linear-gradient(90deg, rgba(255, 46, 151, 0.08) 1px, transparent 1px)',
      backgroundSize: '100% 100%, 100% 100%, 36px 36px, 36px 36px',
    },
    chromeBg: 'rgba(13, 9, 28, 0.94)',
    chromeBorder: 'rgba(0, 240, 255, 0.35)',
    chromeText: '#F1F5FF',
    chromeMuted: '#99B8D9',
    chromeDim: '#6B82A8',
    chromeHoverBg: 'rgba(0, 240, 255, 0.12)',
    chromeDivider: 'rgba(0, 240, 255, 0.22)',
    chromeActiveBg: 'rgba(255, 46, 151, 0.18)',
    chromeActiveText: '#FF5CB0',
    primaryBtnBg: '#DB2777',
    primaryBtnHover: '#BE185D',
    primaryBtnText: '#FFFFFF',
    minimapBg: '#06040D',
    minimapBorder: 'rgba(0, 240, 255, 0.3)',
    minimapFk: 'rgba(0, 240, 255, 0.4)',
    minimapFkActive: '#FF2E97',
    minimapTableFallback: '#00F0FF',
    minimapSelectedFill: '#FF2E97',
    minimapSelectedStroke: '#00F0FF',
    minimapViewportFill: 'rgba(0, 240, 255, 0.12)',
    minimapViewportStroke: '#00F0FF',
    cardBg: '#100C20',
    cardHeaderBg: '#181130',
    cardBorder: 'rgba(0, 240, 255, 0.32)',
    cardHoverBorder: 'rgba(0, 240, 255, 0.75)',
    cardSelectedBorder: '#FF2E97',
    cardShadow: '0 0 18px rgba(0, 240, 255, 0.08), 0 8px 20px rgba(0, 0, 0, 0.6)',
    cardSelectedShadow: '0 0 0 1px rgba(255, 46, 151, 0.7), 0 0 24px rgba(255, 46, 151, 0.28), 0 12px 28px rgba(0, 0, 0, 0.65)',
    cardDivider: 'rgba(0, 240, 255, 0.2)',
    cardTitle: '#E6FEFF',
    cardActionText: '#8BE9FD',
    cardActionHoverBg: 'rgba(0, 240, 255, 0.16)',
    colText: '#D8E8FF',
    colPkText: '#FFFFFF',
    colType: '#00D8E8',
    colRowHover: 'rgba(0, 240, 255, 0.09)',
    colSelectedBg: 'rgba(255, 46, 151, 0.22)',
    colSelectedText: '#FFFFFF',
    pkIcon: '#00F5A0',
    fkIcon: '#FF5CB0',
    nnText: '#C084FC',
    uqText: '#00F0FF',
    fkStroke: 'rgba(0, 240, 255, 0.5)',
    fkHighlightStroke: '#00F0FF',
    fkSelectedStroke: '#FF2E97',
    fkDotFill: '#070511',
    fkBadgeBg: '#100C20',
    fkBadgeBorder: 'rgba(0, 240, 255, 0.45)',
    fkBadgeText: '#00F0FF',
    fkActiveBadgeBg: '#2B0D27',
    fkActiveBadgeBorder: '#FF2E97',
    fkActiveBadgeText: '#FF85C4',
    fkGlowFilter: 'drop-shadow(0 0 4px rgba(0, 240, 255, 0.45))',
    groupLabelBg: 'rgba(13, 9, 28, 0.95)',
    groupLabelText: '#E6FEFF',
    groupFillAlpha: '14',
    emptyBg: '#100C20',
    emptyBorder: 'rgba(0, 240, 255, 0.35)',
    emptyTitle: '#E6FEFF',
    emptyText: '#99B8D9',
  },
  {
    id: 'paper',
    name: 'Paper Light',
    shortName: 'Paper',
    description: 'Clean warm-white graph paper ideal for docs & reviews',
    swatches: ['#F6F4EE', '#FFFFFF', '#2563EB'],
    canvasBg: '#F6F4EE',
    canvasStyle: {
      backgroundColor: '#F6F4EE',
      backgroundImage:
        'linear-gradient(rgba(100, 116, 139, 0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(100, 116, 139, 0.14) 1px, transparent 1px)',
      backgroundSize: '24px 24px',
    },
    chromeBg: 'rgba(255, 255, 255, 0.96)',
    chromeBorder: '#D4CFC3',
    chromeText: '#1E293B',
    chromeMuted: '#475569',
    chromeDim: '#64748B',
    chromeHoverBg: '#F1EFE9',
    chromeDivider: '#E2DDD2',
    chromeActiveBg: 'rgba(37, 99, 235, 0.12)',
    chromeActiveText: '#1D4ED8',
    primaryBtnBg: '#2563EB',
    primaryBtnHover: '#1D4ED8',
    primaryBtnText: '#FFFFFF',
    minimapBg: '#FAF9F5',
    minimapBorder: '#D4CFC3',
    minimapFk: '#94A3B8',
    minimapFkActive: '#2563EB',
    minimapTableFallback: '#64748B',
    minimapSelectedFill: '#2563EB',
    minimapSelectedStroke: '#1D4ED8',
    minimapViewportFill: 'rgba(37, 99, 235, 0.1)',
    minimapViewportStroke: '#2563EB',
    cardBg: '#FFFFFF',
    cardHeaderBg: '#F1EFE9',
    cardBorder: '#CBC5B8',
    cardHoverBorder: '#94A3B8',
    cardSelectedBorder: '#2563EB',
    cardShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
    cardSelectedShadow: '0 0 0 1px rgba(37, 99, 235, 0.45), 0 10px 24px rgba(15, 23, 42, 0.12)',
    cardDivider: '#E2DDD2',
    cardTitle: '#0F172A',
    cardActionText: '#64748B',
    cardActionHoverBg: '#E2DDD2',
    colText: '#334155',
    colPkText: '#0F172A',
    colType: '#64748B',
    colRowHover: '#F5F3EE',
    colSelectedBg: 'rgba(37, 99, 235, 0.12)',
    colSelectedText: '#0F172A',
    pkIcon: '#059669',
    fkIcon: '#D97706',
    nnText: '#64748B',
    uqText: '#0284C7',
    fkStroke: '#64748B',
    fkHighlightStroke: '#2563EB',
    fkSelectedStroke: '#1D4ED8',
    fkDotFill: '#FFFFFF',
    fkBadgeBg: '#FFFFFF',
    fkBadgeBorder: '#CBD5E1',
    fkBadgeText: '#475569',
    fkActiveBadgeBg: '#EFF6FF',
    fkActiveBadgeBorder: '#3B82F6',
    fkActiveBadgeText: '#1D4ED8',
    groupLabelBg: 'rgba(255, 255, 255, 0.96)',
    groupLabelText: '#0F172A',
    groupFillAlpha: '10',
    emptyBg: '#FFFFFF',
    emptyBorder: '#CBC5B8',
    emptyTitle: '#0F172A',
    emptyText: '#475569',
  },
];

export const ERD_THEME_STORAGE_KEY = 'dbforge_erd_theme';

export function getErdCanvasTheme(id: ErdCanvasThemeId): ErdCanvasTheme {
  return ERD_CANVAS_THEMES.find((t) => t.id === id) ?? ERD_CANVAS_THEMES[0];
}

export function loadErdCanvasTheme(): ErdCanvasThemeId {
  try {
    const raw = window.localStorage.getItem(ERD_THEME_STORAGE_KEY);
    if (raw === 'midnight' || raw === 'blueprint' || raw === 'cyber' || raw === 'paper') {
      return raw;
    }
  } catch {
    // ignore storage errors in restricted contexts
  }
  return 'midnight';
}

export function saveErdCanvasTheme(id: ErdCanvasThemeId): void {
  try {
    window.localStorage.setItem(ERD_THEME_STORAGE_KEY, id);
  } catch {
    // ignore storage errors
  }
}
