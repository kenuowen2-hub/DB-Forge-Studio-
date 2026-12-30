import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleProject } from '../data/sampleProject';
import { searchSchemaObjects } from './schemaSearch';

test('searchSchemaObjects matches all tables when query is empty', () => {
  const project = createSampleProject();
  const res = searchSchemaObjects(project.schema, '   ');
  assert.equal(res.isActive, false);
  assert.equal(res.tableMatches.length, 5);
  assert.equal(res.totalColumnMatches, 0);
});

test('searchSchemaObjects finds columns across multiple tables', () => {
  const project = createSampleProject();
  const res = searchSchemaObjects(project.schema, 'email');
  assert.equal(res.isActive, true);
  assert.deepEqual(
    res.tableMatches.map((m) => m.table.name),
    ['users', 'customers']
  );
  assert.equal(res.totalColumnMatches, 2);
  assert.equal(res.tableMatches[0].matchedColumns[0].name, 'email');
  assert.equal(res.tableMatches[1].matchedColumns[0].name, 'email');
});

test('searchSchemaObjects matches column data types and foreign key columns', () => {
  const project = createSampleProject();
  const byType = searchSchemaObjects(project.schema, 'decimal');
  assert.deepEqual(
    byType.tableMatches.map((m) => m.table.name),
    ['accounts', 'transactions']
  );

  const byCol = searchSchemaObjects(project.schema, 'actor_user_id');
  assert.equal(byCol.tableMatches.length, 1);
  assert.equal(byCol.tableMatches[0].table.name, 'audit_logs');
  assert.equal(byCol.tableMatches[0].matchedColumns[0].name, 'actor_user_id');
});

test('searchSchemaObjects matches views and enum values', () => {
  const project = createSampleProject();
  const res = searchSchemaObjects(project.schema, 'frozen');
  assert.equal(res.enumMatches.length, 1);
  assert.equal(res.enumMatches[0].name, 'account_status');

  const viewRes = searchSchemaObjects(project.schema, 'customer_balances');
  assert.equal(viewRes.viewMatches.length, 1);
  assert.equal(viewRes.viewMatches[0].name, 'active_customer_balances');
});
