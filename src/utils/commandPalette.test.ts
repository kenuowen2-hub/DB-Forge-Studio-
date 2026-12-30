import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectFromTemplate } from '../data/projectTemplates.ts';
import { buildCommandItems, filterCommandItems } from './commandPalette.ts';

test('command palette builds items across workspaces, objects, queries, and projects', () => {
  const p1 = createProjectFromTemplate('core_ledger', { name: 'Core Ledger' });
  const p2 = createProjectFromTemplate('ecommerce', { name: 'Shop' });

  const items = buildCommandItems({
    schema: p1.schema,
    savedQueries: [
      {
        id: 'sq_1',
        title: 'High Value Accounts',
        sql: 'SELECT * FROM accounts WHERE balance > 10000;',
        folder: 'Finance',
        createdAt: '2026-12-29T00:00:00Z',
        updatedAt: '2026-12-29T00:00:00Z',
      },
    ],
    projects: [p1, p2],
    activeProjectId: p1.id,
    canUndo: true,
    canRedo: false,
  });

  const defaultList = filterCommandItems(items, '');
  assert.ok(defaultList.some((i) => i.id === 'act:projects'));
  assert.ok(defaultList.some((i) => i.id === 'query:sq_1'));
  assert.ok(defaultList.some((i) => i.id === `proj:${p2.id}`));
  assert.ok(!defaultList.some((i) => i.category === 'Column'));

  const colHits = filterCommandItems(items, 'account_number');
  assert.ok(colHits.some((i) => i.category === 'Column' && i.title.includes('account_number')));

  const viewHits = filterCommandItems(items, 'active_customer_balances');
  assert.equal(viewHits[0]?.category, 'View');
});
