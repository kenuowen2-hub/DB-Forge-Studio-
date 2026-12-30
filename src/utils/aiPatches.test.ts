import assert from 'node:assert/strict';
import test from 'node:test';
import { createSampleProject } from '../data/sampleProject';
import { PATCH_OP_KINDS } from '../types/ai';
import { PATCH_OP_SCHEMA } from '../../server/aiSchemas';
import {
  applyAiPatches,
  deepClone,
  isDestructivePatch,
  mergeGeneratedSchema,
  normalizeAbstractType,
  normalizeRowsJson,
} from './aiPatches';

test('normalizeAbstractType maps dialect types safely to canonical AbstractDataType', () => {
  assert.equal(normalizeAbstractType('SERIAL'), 'INT');
  assert.equal(normalizeAbstractType('BIGSERIAL'), 'BIGINT');
  assert.equal(normalizeAbstractType('NUMERIC(10,2)'), 'DECIMAL');
  assert.equal(normalizeAbstractType('JSONB'), 'JSON');
  assert.equal(normalizeAbstractType('TIMESTAMPTZ'), 'TIMESTAMP');
  assert.equal(normalizeAbstractType('NVARCHAR2'), 'VARCHAR');
});

test('PATCH_OP_KINDS stays synchronized with server PATCH_OP_SCHEMA enum', () => {
  assert.deepEqual([...PATCH_OP_SCHEMA.properties.op.enum], [...PATCH_OP_KINDS]);
});

test('deepClone isolates nested structures from mutation', () => {
  const original = { nested: { list: [1, 2, 3], flag: true } };
  const cloned = deepClone(original);
  cloned.nested.list.push(4);
  assert.deepEqual(original.nested.list, [1, 2, 3]);
  assert.deepEqual(cloned.nested.list, [1, 2, 3, 4]);
});

test('normalizeRowsJson parses valid row arrays and safely discards corrupt inputs', () => {
  assert.deepEqual(normalizeRowsJson('{invalid'), []);
  assert.deepEqual(normalizeRowsJson('{"not":"an array"}'), []);
  assert.deepEqual(normalizeRowsJson(null), []);
  assert.deepEqual(
    normalizeRowsJson('[null, 42, "bad", [1], {"id": 1, "name": "Ada"}]'),
    [{ id: 1, name: 'Ada' }]
  );
  assert.deepEqual(
    normalizeRowsJson([null, { id: 2, active: true }, 'skip']),
    [{ id: 2, active: true }]
  );
});

test('mergeGeneratedSchema merges new tables, FKs, views, and sample rows without dropping existing tables', () => {
  const proj = createSampleProject();
  const initialCount = proj.schema.tables.length;
  const merged = mergeGeneratedSchema(
    proj.schema,
    proj.sampleRows,
    {
      projectTitle: 'School Extension',
      summary: 'Adds students and enrollments',
      tables: [
        {
          name: 'students',
          comment: 'Enrolled students',
          columns: [
            { name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true },
            { name: 'full_name', type: 'VARCHAR', length: '120', notNull: true },
          ],
        },
        {
          name: 'enrollments',
          columns: [
            { name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true },
            { name: 'student_id', type: 'BIGINT', notNull: true },
          ],
        },
      ],
      foreignKeys: [
        {
          sourceTable: 'enrollments',
          sourceColumn: 'student_id',
          targetTable: 'students',
          targetColumn: 'id',
          cardinality: '1:N',
          onDelete: 'CASCADE',
        },
      ],
      views: [
        {
          name: 'student_enrollment_counts',
          query: 'SELECT s.id, COUNT(e.id) AS total FROM students s LEFT JOIN enrollments e ON e.student_id = s.id GROUP BY s.id',
        },
      ],
      starterQueries: [{ title: 'List Students', sql: 'SELECT * FROM students LIMIT 10;' }],
      sampleRows: [
        {
          tableName: 'students',
          rows: [{ values: [{ column: 'id', value: '1' }, { column: 'full_name', value: 'Ada Lovelace' }] }],
        },
      ],
    },
    'merge'
  );

  assert.equal(merged.nextSchema.tables.length, initialCount + 2);
  assert.equal(merged.addedForeignKeys, 1);
  assert.equal(merged.addedViews, 1);
  assert.equal(merged.newSqlTabs.length, 1);
  assert.equal(merged.nextSampleRows.students[0].full_name, 'Ada Lovelace');
});

test('applyAiPatches applies safe patches deterministically and blocks destructive patches unless confirmed', () => {
  const proj = createSampleProject();
  const res = applyAiPatches(
    proj.schema,
    proj.sampleRows,
    [],
    [
      {
        op: 'addColumn',
        description: 'Add soft-delete timestamp to users',
        tableName: 'users',
        column: { name: 'deleted_at', type: 'TIMESTAMP', notNull: false },
      },
      {
        op: 'addIndex',
        description: 'Index customer email',
        tableName: 'customers',
        index: { name: 'idx_customers_email', columns: ['email'], unique: true },
      },
      {
        op: 'dropTable',
        description: 'Drop audit_logs',
        tableName: 'audit_logs',
      },
    ]
  );

  assert.equal(res.applied.length, 2);
  assert.equal(res.destructiveBlocked.length, 1);
  assert.equal(isDestructivePatch(res.destructiveBlocked[0]), true);
  assert.ok(res.nextSchema.tables.some((t) => t.name === 'audit_logs'));
  assert.ok(
    res.nextSchema.tables
      .find((t) => t.name === 'users')
      ?.columns.some((c) => c.name === 'deleted_at')
  );
  assert.ok(
    res.nextSchema.tables
      .find((t) => t.name === 'customers')
      ?.indexes.some((i) => i.name === 'idx_customers_email')
  );

  const confirmed = applyAiPatches(
    res.nextSchema,
    res.nextSampleRows,
    res.nextSqlTabs,
    res.destructiveBlocked,
    { allowDestructive: true }
  );
  assert.equal(confirmed.applied.length, 1);
  assert.equal(
    confirmed.nextSchema.tables.some((t) => t.name === 'audit_logs'),
    false
  );
});

test('dropTable emits warnings for referencing views and SQL tabs and matches identifiers case-insensitively', () => {
  const proj = createSampleProject();
  const customTabs = [{ id: 't1', title: 'Accounts Report', sql: 'SELECT * FROM ACCOUNTS;' }];
  const withView = {
    ...proj.schema,
    views: [
      ...proj.schema.views,
      { id: 'v_acc', name: 'v_accounts_summary', query: 'SELECT id FROM accounts' },
    ],
  };

  const dropped = applyAiPatches(
    withView,
    { Accounts: [{ id: 1, name: 'Main' }] },
    customTabs,
    [{ op: 'dropTable', description: 'Drop accounts', tableName: 'ACCOUNTS' }],
    { allowDestructive: true }
  );

  assert.equal(dropped.applied.length, 1);
  assert.equal('Accounts' in dropped.nextSampleRows, false);
  assert.ok(dropped.warnings.some((w) => w.includes('v_accounts_summary')));
  assert.ok(dropped.warnings.some((w) => w.includes('Accounts Report')));

  const delRes = applyAiPatches(
    proj.schema,
    { Customers: [{ id: 1 }, { id: 2 }] },
    [],
    [{ op: 'deleteRows', description: 'Delete first row', tableName: 'CUSTOMERS', rowIndicesToDelete: [0, 99] }],
    { allowDestructive: true }
  );
  assert.equal(delRes.applied.length, 1);
  assert.equal(delRes.nextSampleRows.Customers.length, 1);
});
