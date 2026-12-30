import assert from 'node:assert/strict';
import test from 'node:test';
import { createSampleProject } from '../data/sampleProject';
import {
  applyAiPatches,
  isDestructivePatch,
  mergeGeneratedSchema,
  normalizeAbstractType,
} from './aiPatches';

test('normalizeAbstractType maps dialect types safely to canonical AbstractDataType', () => {
  assert.equal(normalizeAbstractType('SERIAL'), 'INT');
  assert.equal(normalizeAbstractType('BIGSERIAL'), 'BIGINT');
  assert.equal(normalizeAbstractType('NUMERIC(10,2)'), 'DECIMAL');
  assert.equal(normalizeAbstractType('JSONB'), 'JSON');
  assert.equal(normalizeAbstractType('TIMESTAMPTZ'), 'TIMESTAMP');
  assert.equal(normalizeAbstractType('NVARCHAR2'), 'VARCHAR');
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
