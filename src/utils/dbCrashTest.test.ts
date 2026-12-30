import test from 'node:test';
import assert from 'node:assert/strict';
import { runDatabaseCrashTest } from './dbCrashTest';
import type { CanonicalSchema } from '../types/schema';

const healthySchema: CanonicalSchema = {
  tables: [
    {
      id: 't_users',
      name: 'users',
      x: 0,
      y: 0,
      columns: [
        { id: 'c1', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
        { id: 'c2', name: 'email', type: 'VARCHAR', length: '180', primaryKey: false, autoIncrement: false, notNull: true, unique: true },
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
        { id: 'c3', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
        { id: 'c4', name: 'user_id', type: 'BIGINT', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
        { id: 'c5', name: 'amount', type: 'DECIMAL', length: '12,2', primaryKey: false, autoIncrement: false, notNull: true, unique: false, checkConstraint: 'amount > 0' },
        { id: 'c6', name: 'status', type: 'VARCHAR', length: '20', primaryKey: false, autoIncrement: false, notNull: true, unique: false, enumName: 'order_status' },
      ],
      indexes: [{ id: 'i1', name: 'idx_orders_user', columns: ['user_id'], unique: false }],
      uniqueConstraints: [],
      checks: [],
    },
  ],
  foreignKeys: [
    {
      id: 'fk1',
      name: 'fk_orders_user',
      sourceTableId: 't_orders',
      sourceColumn: 'user_id',
      targetTableId: 't_users',
      targetColumn: 'id',
      cardinality: '1:N',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
  ],
  enums: [{ id: 'e1', name: 'order_status', values: ['PAID', 'PENDING'] }],
  views: [
    { id: 'v1', name: 'order_users', query: 'SELECT o.id, u.email, o.amount FROM orders o JOIN users u ON o.user_id = u.id' },
  ],
};

test('runDatabaseCrashTest reports SAFE on valid schema, rows, views, and queries', () => {
  const report = runDatabaseCrashTest({
    schema: healthySchema,
    dialect: 'postgres',
    sampleRows: {
      users: [{ id: 1, email: 'a@test.com' }],
      orders: [{ id: 10, user_id: 1, amount: 42.5, status: 'PAID' }],
    },
    queries: [{ title: 'Recent Orders', sql: 'SELECT * FROM orders WHERE amount > 10 LIMIT 5;' }],
  });
  assert.equal(report.verdict, 'SAFE');
  assert.equal(report.counts.crashes, 0);
  assert.equal(report.crashScore, 100);
});

test('runDatabaseCrashTest catches FK type mismatch, orphan rows, bad CHECK, broken view, and missing table query', () => {
  const broken: CanonicalSchema = {
    ...healthySchema,
    tables: [
      healthySchema.tables[0],
      {
        ...healthySchema.tables[1],
        columns: healthySchema.tables[1].columns.map((c) =>
          c.name === 'user_id' ? { ...c, type: 'UUID' as const } : c
        ),
      },
    ],
    views: [
      { id: 'v_bad', name: 'broken_view', query: 'SELECT * FROM ghost_table' },
    ],
  };

  const report = runDatabaseCrashTest({
    schema: broken,
    dialect: 'postgres',
    sampleRows: {
      users: [{ id: 1, email: 'a@test.com' }],
      orders: [{ id: 10, user_id: 999, amount: -5, status: 'UNKNOWN' }],
    },
    queries: [
      { title: 'Delete All', sql: 'DELETE FROM orders;' },
      { title: 'Bad Query', sql: 'SELECT * FROM nonexistent_tbl;' },
    ],
  });

  assert.equal(report.verdict, 'WILL_CRASH');
  assert.ok(report.counts.crashes >= 4);
  assert.ok(report.checks.some((c) => c.title.includes('FK type mismatch')));
  assert.ok(report.checks.some((c) => c.title.includes('CHECK constraint failed')));
  assert.ok(report.checks.some((c) => c.title.includes('Invalid ENUM value')));
  assert.ok(report.checks.some((c) => c.title.includes('ghost_table')));
  assert.ok(report.checks.some((c) => c.title.includes('Unguarded UPDATE/DELETE')));
  assert.ok(report.checks.some((c) => c.title.includes('nonexistent_tbl')));
});

test('runDatabaseCrashTest stress mode generates isolated Faker.js rows without mutating input', () => {
  const inputRows = {
    users: [{ id: 1, email: 'seed@example.com' }],
    orders: [{ id: 10, user_id: 1, amount: 99, status: 'PAID' }],
  };
  const report = runDatabaseCrashTest({
    schema: healthySchema,
    dialect: 'postgres',
    sampleRows: inputRows,
    queries: [{ title: 'All Orders', sql: 'SELECT * FROM orders LIMIT 10;' }],
    stressMode: true,
    stressRowsPerTable: 15,
  });
  assert.equal(inputRows.users.length, 1);
  assert.equal(inputRows.orders.length, 1);
  assert.ok(report.sandboxRowCount >= 32);
  assert.ok(report.checks.some((c) => c.id === 'stress_seed' && c.status === 'pass'));
});
