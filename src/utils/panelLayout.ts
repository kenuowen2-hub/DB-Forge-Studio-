export const PANEL_LAYOUT_STORAGE_KEY = 'dbforge_studio_panel_layout_v1';

export type PanelKey = 'leftSidebar' | 'rightInspector' | 'bottomDrawer' | 'aiCopilot';

export interface PanelVisibility {
  leftSidebar: boolean;
  rightInspector: boolean;
  bottomDrawer: boolean;
  aiCopilot: boolean;
}

export interface PersistedPanelLayout {
  visibility: PanelVisibility;
  zenMode: boolean;
  preZenVisibility: PanelVisibility | null;
}

export const DEFAULT_PANEL_VISIBILITY: PanelVisibility = {
  leftSidebar: true,
  rightInspector: true,
  bottomDrawer: true,
  aiCopilot: false,
};

export const DEFAULT_PANEL_LAYOUT: PersistedPanelLayout = {
  visibility: { ...DEFAULT_PANEL_VISIBILITY },
  zenMode: false,
  preZenVisibility: null,
};

function sanitizeVisibility(raw: unknown): PanelVisibility {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    leftSidebar:
      typeof obj.leftSidebar === 'boolean' ? obj.leftSidebar : DEFAULT_PANEL_VISIBILITY.leftSidebar,
    rightInspector:
      typeof obj.rightInspector === 'boolean'
        ? obj.rightInspector
        : DEFAULT_PANEL_VISIBILITY.rightInspector,
    bottomDrawer:
      typeof obj.bottomDrawer === 'boolean'
        ? obj.bottomDrawer
        : DEFAULT_PANEL_VISIBILITY.bottomDrawer,
    aiCopilot:
      typeof obj.aiCopilot === 'boolean' ? obj.aiCopilot : DEFAULT_PANEL_VISIBILITY.aiCopilot,
  };
}

export function normalizePanelLayout(raw: unknown): PersistedPanelLayout {
  if (!raw || typeof raw !== 'object') {
    return {
      visibility: { ...DEFAULT_PANEL_VISIBILITY },
      zenMode: false,
      preZenVisibility: null,
    };
  }
  const obj = raw as Record<string, unknown>;
  const visibility = sanitizeVisibility(obj.visibility);
  const zenMode = obj.zenMode === true;
  const preZenVisibility =
    obj.preZenVisibility && typeof obj.preZenVisibility === 'object'
      ? sanitizeVisibility(obj.preZenVisibility)
      : null;

  return {
    visibility,
    zenMode,
    preZenVisibility: zenMode ? preZenVisibility ?? { ...DEFAULT_PANEL_VISIBILITY } : null,
  };
}

export function loadPanelLayout(
  storage: Pick<Storage, 'getItem'> | null | undefined =
    typeof localStorage !== 'undefined' ? localStorage : null
): PersistedPanelLayout {
  if (!storage) return normalizePanelLayout(null);
  try {
    const raw = storage.getItem(PANEL_LAYOUT_STORAGE_KEY);
    if (!raw) return normalizePanelLayout(null);
    return normalizePanelLayout(JSON.parse(raw));
  } catch {
    return normalizePanelLayout(null);
  }
}

export function savePanelLayout(
  layout: PersistedPanelLayout,
  storage: Pick<Storage, 'setItem'> | null | undefined =
    typeof localStorage !== 'undefined' ? localStorage : null
): void {
  if (!storage) return;
  try {
    storage.setItem(PANEL_LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function setSinglePanelVisibility(
  layout: PersistedPanelLayout,
  panel: PanelKey,
  nextVisible: boolean
): PersistedPanelLayout {
  const nextVisibility: PanelVisibility = {
    ...layout.visibility,
    [panel]: nextVisible,
  };

  // Opening any panel while in Zen Mode cleanly exits Zen Mode
  // so the user stays in control without losing the panel they just opened.
  if (layout.zenMode && nextVisible) {
    return {
      visibility: nextVisibility,
      zenMode: false,
      preZenVisibility: null,
    };
  }

  return {
    ...layout,
    visibility: nextVisibility,
  };
}

export function toggleSinglePanel(
  layout: PersistedPanelLayout,
  panel: PanelKey
): PersistedPanelLayout {
  return setSinglePanelVisibility(layout, panel, !layout.visibility[panel]);
}

export function toggleZenMode(layout: PersistedPanelLayout): PersistedPanelLayout {
  if (!layout.zenMode) {
    return {
      visibility: {
        leftSidebar: false,
        rightInspector: false,
        bottomDrawer: false,
        aiCopilot: false,
      },
      zenMode: true,
      preZenVisibility: { ...layout.visibility },
    };
  }

  return {
    visibility: layout.preZenVisibility
      ? { ...layout.preZenVisibility }
      : { ...DEFAULT_PANEL_VISIBILITY },
    zenMode: false,
    preZenVisibility: null,
  };
}

export function areAllPanelsHidden(visibility: PanelVisibility): boolean {
  return (
    !visibility.leftSidebar &&
    !visibility.rightInspector &&
    !visibility.bottomDrawer &&
    !visibility.aiCopilot
  );
}
