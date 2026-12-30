import test from 'node:test';
import assert from 'node:assert/strict';
import { createProjectFromTemplate, PROJECT_TEMPLATES } from '../data/projectTemplates.ts';
import {
  countProjectRows,
  duplicateProjectRecord,
  removeProjectById,
  upsertProject,
} from './projectStore.ts';

test('starter templates create valid distinct schemas with dialect override', () => {
  assert.ok(PROJECT_TEMPLATES.length >= 4);
  const ecom = createProjectFromTemplate('ecommerce', { name: 'Shop V2', dialect: 'mysql' });
  assert.equal(ecom.name, 'Shop V2');
  assert.equal(ecom.dialect, 'mysql');
  assert.ok(ecom.schema.tables.length >= 5);
  assert.ok(ecom.schema.enums.length >= 2);
  assert.ok(countProjectRows(ecom) > 0);

  const blank = createProjectFromTemplate('blank', { name: 'Scratch', dialect: 'sqlite' });
  assert.equal(blank.schema.tables.length, 0);
  assert.equal(blank.dialect, 'sqlite');
});

test('project store helpers upsert, duplicate, and remove cleanly', () => {
  const p1 = createProjectFromTemplate('core_ledger', { name: 'Ledger' });
  const p2 = duplicateProjectRecord(p1);
  assert.notEqual(p1.id, p2.id);
  assert.equal(p2.name, 'Ledger (Copy)');

  const list = upsertProject([p1], p2);
  assert.equal(list.length, 2);

  const removed = removeProjectById(list, p1.id);
  assert.equal(removed.projects.length, 1);
  assert.equal(removed.nextActiveId, p2.id);
});
