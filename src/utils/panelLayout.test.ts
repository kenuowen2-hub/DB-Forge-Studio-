import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PANEL_LAYOUT,
  DEFAULT_PANEL_VISIBILITY,
  PANEL_LAYOUT_STORAGE_KEY,
  areAllPanelsHidden,
  loadPanelLayout,
  normalizePanelLayout,
  savePanelLayout,
  setSinglePanelVisibility,
  toggleSinglePanel,
  toggleZenMode,
} from './panelLayout.ts';

function createMemoryStorage(initial?: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

test('loadPanelLayout returns defaults when storage is empty or corrupted', () => {
  assert.deepEqual(loadPanelLayout(createMemoryStorage()), DEFAULT_PANEL_LAYOUT);
  assert.deepEqual(
    loadPanelLayout(createMemoryStorage({ [PANEL_LAYOUT_STORAGE_KEY]: '{bad json' })),
    DEFAULT_PANEL_LAYOUT
  );
  assert.deepEqual(normalizePanelLayout('invalid'), DEFAULT_PANEL_LAYOUT);
});

test('savePanelLayout and loadPanelLayout round-trip visibility and zen state', () => {
  const storage = createMemoryStorage();
  const saved = {
    visibility: {
      leftSidebar: false,
      rightInspector: true,
      bottomDrawer: false,
      aiCopilot: true,
    },
    zenMode: false,
    preZenVisibility: null,
  };
  savePanelLayout(saved, storage);
  assert.deepEqual(loadPanelLayout(storage), saved);
});

test('toggleSinglePanel flips each panel independently', () => {
  let state = DEFAULT_PANEL_LAYOUT;
  state = toggleSinglePanel(state, 'leftSidebar');
  assert.equal(state.visibility.leftSidebar, false);
  assert.equal(state.visibility.rightInspector, true);
  assert.equal(state.visibility.bottomDrawer, true);
  assert.equal(state.visibility.aiCopilot, false);

  state = toggleSinglePanel(state, 'aiCopilot');
  assert.equal(state.visibility.aiCopilot, true);
  assert.equal(state.visibility.leftSidebar, false);

  state = toggleSinglePanel(state, 'bottomDrawer');
  assert.equal(state.visibility.bottomDrawer, false);
  state = toggleSinglePanel(state, 'rightInspector');
  assert.equal(state.visibility.rightInspector, false);
});

test('toggleZenMode hides all panels and restores the exact prior layout snapshot', () => {
  const custom = {
    visibility: {
      leftSidebar: true,
      rightInspector: false,
      bottomDrawer: true,
      aiCopilot: true,
    },
    zenMode: false,
    preZenVisibility: null,
  };

  const zen = toggleZenMode(custom);
  assert.equal(zen.zenMode, true);
  assert.equal(areAllPanelsHidden(zen.visibility), true);
  assert.deepEqual(zen.preZenVisibility, custom.visibility);

  const restored = toggleZenMode(zen);
  assert.equal(restored.zenMode, false);
  assert.equal(restored.preZenVisibility, null);
  assert.deepEqual(restored.visibility, custom.visibility);
});

test('exiting Zen Mode without a stored snapshot falls back to defaults', () => {
  const normalized = normalizePanelLayout({
    visibility: {
      leftSidebar: false,
      rightInspector: false,
      bottomDrawer: false,
      aiCopilot: false,
    },
    zenMode: true,
  });
  assert.deepEqual(normalized.preZenVisibility, DEFAULT_PANEL_VISIBILITY);

  const restored = toggleZenMode(normalized);
  assert.equal(restored.zenMode, false);
  assert.deepEqual(restored.visibility, DEFAULT_PANEL_VISIBILITY);
});

test('opening a single panel while in Zen Mode exits Zen Mode and keeps that panel open', () => {
  const zen = toggleZenMode(DEFAULT_PANEL_LAYOUT);
  assert.equal(zen.zenMode, true);

  const opened = setSinglePanelVisibility(zen, 'bottomDrawer', true);
  assert.equal(opened.zenMode, false);
  assert.equal(opened.preZenVisibility, null);
  assert.equal(opened.visibility.bottomDrawer, true);
  assert.equal(opened.visibility.leftSidebar, false);
  assert.equal(opened.visibility.rightInspector, false);
  assert.equal(opened.visibility.aiCopilot, false);
});
