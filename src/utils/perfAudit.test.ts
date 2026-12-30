import assert from 'node:assert/strict';
import test from 'node:test';
import type { CanonicalSchema } from '../types/schema';
import {
  formatPerfReportMarkdown,
  runDatabasePerformanceAudit,
} from './perfAudit';

function makeBaseSchema(): CanonicalSchema {
  return {
    enums: [],
    views: [],
    tables: [
      {
        id: 't_users',
        name: 'users',
        x: 0,
        y: 0,
        columns: [
          { id: 'c1', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
          { id: 'c2', name: 'email', type: 'VARCHAR', length: '180', primaryKey: false, autoIncrement: false, notNull: true, unique: true },
          { id: 'c3', name: 'name', type: 'VARCHAR', length: '120', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
        ],
        indexes: [],
        uniqueConstraints: [],
        checks: [],
      },
      {
        id: 't_orders',
        name: 'orders',
        x: 320,
        y: 0,
        columns: [
          { id: 'o1', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
          { id: 'o2', name: 'user_id', type: 'BIGINT', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
          { id: 'o3', name: 'status', type: 'VARCHAR', length: '32', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
          { id: 'o4', name: 'created_at', type: 'TIMESTAMP', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
        ],
        indexes: [
          { id: 'i1', name: 'idx_orders_user_id', columns: ['user_id'], unique: false, type: 'BTREE' },
          { id: 'i2', name: 'idx_orders_status', columns: ['status'], unique: false, type: 'BTREE' },
          { id: 'i3', name: 'idx_orders_created_at', columns: ['created_at'], unique: false, type: 'BTREE' },
        ],
        uniqueConstraints: [],
        checks: [],
      },
    ],
    foreignKeys: [
      {
        id: 'fk1',
        name: 'fk_orders_user_id',
        sourceTableId: 't_orders',
        sourceColumn: 'user_id',
        targetTableId: 't_users',
        targetColumn: 'id',
        cardinality: '1:N',
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
    ],
  };
}

test('well-indexed schema passes with grade A and zero critical/high findings', () => {
  const report = runDatabasePerformanceAudit({
    schema: makeBaseSchema(),
    dialect: 'postgres',
  });
  assert.equal(report.stats.missingPrimaryKeys, 0);
  assert.equal(report.stats.unindexedForeignKeys, 0);
  assert.equal(report.stats.missingIndexes, 0);
  assert.equal(report.score, 100);
  assert.equal(report.grade, 'A');
  assert.equal(report.findings.length, 0);
});

test('detects missing primary keys with modifyColumn or addColumn patches', () => {
  const schema = makeBaseSchema();
  schema.tables.push({
    id: 't_events',
    name: 'events',
    x: 0,
    y: 300,
    columns: [
      { id: 'e1', name: 'id', type: 'UUID', primaryKey: false, autoIncrement: false, notNull: false, unique: false },
      { id: 'e2', name: 'payload', type: 'TEXT', primaryKey: false, autoIncrement: false, notNull: false, unique: false },
    ],
    indexes: [],
    uniqueConstraints: [],
    checks: [],
  });
  schema.tables.push({
    id: 't_logs',
    name: 'raw_logs',
    x: 320,
    y: 300,
    columns: [
      { id: 'l1', name: 'message', type: 'TEXT', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
    ],
    indexes: [],
    uniqueConstraints: [],
    checks: [],
  });

  const report = runDatabasePerformanceAudit({ schema, dialect: 'postgres' });
  assert.equal(report.stats.missingPrimaryKeys, 2);

  const eventsFinding = report.findings.find((f) => f.tableName === 'events' && f.category === 'missing-pk');
  assert.ok(eventsFinding);
  assert.equal(eventsFinding.severity, 'critical');
  assert.equal(eventsFinding.patches[0].op, 'modifyColumn');

  const logsFinding = report.findings.find((f) => f.tableName === 'raw_logs' && f.category === 'missing-pk');
  assert.ok(logsFinding);
  assert.equal(logsFinding.patches[0].op, 'addColumn');
  assert.ok(report.score <= 50);
});

test('flags FK that is not a leading column in composite index', () => {
  const schema = makeBaseSchema();
  const orders = schema.tables.find((t) => t.name === 'orders')!;
  orders.indexes = [
    { id: 'i_comp', name: 'idx_orders_status_user', columns: ['status', 'user_id'], unique: false, type: 'BTREE' },
    { id: 'i_time', name: 'idx_orders_created_at', columns: ['created_at'], unique: false, type: 'BTREE' },
  ];

  const report = runDatabasePerformanceAudit({ schema, dialect: 'mysql' });
  assert.equal(report.stats.unindexedForeignKeys, 1);
  const fkFinding = report.findings.find((f) => f.category === 'unindexed-fk');
  assert.ok(fkFinding);
  assert.equal(fkFinding.severity, 'high');
  assert.match(fkFinding.sqlFix, /CREATE INDEX `idx_orders_user_id` ON `orders` \(`user_id`\);/);
  assert.equal(fkFinding.patches[0].op, 'addIndex');
});

test('detects duplicate and leftmost-prefix redundant indexes', () => {
  const schema = makeBaseSchema();
  const orders = schema.tables.find((t) => t.name === 'orders')!;
  orders.indexes.push(
    { id: 'i_dup', name: 'idx_orders_status_dup', columns: ['status'], unique: false, type: 'BTREE' },
    { id: 'i_wide', name: 'idx_orders_user_status', columns: ['user_id', 'status'], unique: false, type: 'BTREE' }
  );

  const report = runDatabasePerformanceAudit({ schema, dialect: 'postgres' });
  assert.equal(report.stats.redundantIndexes, 2);
  const md = formatPerfReportMarkdown(report);
  assert.match(md, /Database Performance Audit/);
  assert.match(md, /DROP INDEX/);
});

test('does not suggest standalone temporal index when composite index already pairs it', () => {
  const schema = makeBaseSchema();
  const orders = schema.tables.find((t) => t.name === 'orders')!;
  orders.indexes = [
    { id: 'i_pair', name: 'idx_orders_status_created_at', columns: ['status', 'created_at'], unique: false, type: 'BTREE' },
    { id: 'i_fk', name: 'idx_orders_user_id', columns: ['user_id'], unique: false, type: 'BTREE' },
  ];

  const report = runDatabasePerformanceAudit({ schema, dialect: 'postgres' });
  assert.equal(report.stats.missingIndexes, 0);
  assert.equal(report.stats.unindexedForeignKeys, 0);
  assert.equal(report.score, 100);
  assert.equal(report.grade, 'A');
});

