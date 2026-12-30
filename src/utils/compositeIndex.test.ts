import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCompositeIndexDraft,
  buildAutoIndexName,
  compileIndexPreviewSql,
  recommendCompositeIndexes,
} from './compositeIndex';
import { compileSchemaDDL } from '../compilers/sqlCompiler';
import type { CanonicalSchema, SchemaTable } from '../types/schema';

const accountsTable: SchemaTable = {
  id: 't_accounts',
  name: 'accounts',
  x: 0,
  y: 0,
  columns: [
    { id: 'c1', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
    { id: 'c2', name: 'customer_id', type: 'UUID', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
    { id: 'c3', name: 'status', type: 'VARCHAR', length: '20', primaryKey: false, autoIncrement: false, notNull: true, unique: false, enumName: 'account_status' },
    { id: 'c4', name: 'opened_at', type: 'TIMESTAMP', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
    { id: 'c5', name: 'notes', type: 'TEXT', primaryKey: false, autoIncrement: false, notNull: false, unique: false },
  ],
  indexes: [
    { id: 'idx1', name: 'idx_accounts_customer_status', columns: ['customer_id', 'status'], unique: false, type: 'BTREE' },
  ],
  uniqueConstraints: [],
  checks: [],
};

const sampleSchema: CanonicalSchema = {
  tables: [accountsTable],
  foreignKeys: [
    {
      id: 'fk1',
      name: 'fk_accounts_customer',
      sourceTableId: 't_accounts',
      sourceColumn: 'customer_id',
      targetTableId: 't_customers',
      targetColumn: 'id',
      cardinality: '1:N',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
  ],
  enums: [{ id: 'e1', name: 'account_status', values: ['ACTIVE', 'FROZEN'] }],
  views: [],
};

test('buildAutoIndexName formats unique and standard names cleanly', () => {
  assert.equal(buildAutoIndexName('accounts', ['customer_id', 'opened_at'], false), 'idx_accounts_customer_id_opened_at');
  assert.equal(buildAutoIndexName('accounts', ['customer_id', 'status'], true), 'uidx_accounts_customer_id_status');
});

test('compileIndexPreviewSql emits DESC direction and partial WHERE for postgres', () => {
  const sql = compileIndexPreviewSql(
    'accounts',
    {
      name: 'idx_acc_cust_opened',
      columns: ['customer_id', 'opened_at'],
      columnDirections: ['ASC', 'DESC'],
      unique: false,
      type: 'BTREE',
      whereClause: "status = 'ACTIVE'",
    },
    'postgres'
  );
  assert.equal(
    sql,
    `CREATE INDEX "idx_acc_cust_opened" ON "accounts" ("customer_id", "opened_at" DESC) WHERE status = 'ACTIVE';`
  );
});

test('compileSchemaDDL includes DESC and partial WHERE clauses on SchemaIndex', () => {
  const schemaWithIdx: CanonicalSchema = {
    ...sampleSchema,
    tables: [
      {
        ...accountsTable,
        indexes: [
          {
            id: 'idx_desc',
            name: 'idx_accounts_timeline',
            columns: ['customer_id', 'opened_at'],
            columnDirections: ['ASC', 'DESC'],
            unique: false,
            type: 'BTREE',
            whereClause: "status = 'ACTIVE'",
          },
        ],
      },
    ],
  };
  const ddl = compileSchemaDDL(schemaWithIdx, 'postgres');
  assert.ok(ddl.includes(`CREATE INDEX "idx_accounts_timeline" ON "accounts" ("customer_id", "opened_at" DESC) WHERE status = 'ACTIVE';`));
});

test('recommendCompositeIndexes suggests FK+timestamp and avoids existing duplicates', () => {
  const recs = recommendCompositeIndexes(accountsTable, sampleSchema);
  assert.ok(recs.some((r) => r.columns.join(',') === 'customer_id,opened_at'));
  assert.ok(!recs.some((r) => r.columns.join(',') === 'customer_id,status'));
});

test('analyzeCompositeIndexDraft flags duplicates, ESR ordering, TEXT columns, and HASH+UNIQUE', () => {
  const dupHints = analyzeCompositeIndexDraft(
    accountsTable,
    { name: 'idx_new', columns: ['customer_id', 'status'], columnDirections: ['ASC', 'ASC'], unique: false, type: 'BTREE', whereClause: '' },
    'postgres'
  );
  assert.ok(dupHints.some((h) => h.title.includes('Duplicates')));

  const esrHints = analyzeCompositeIndexDraft(
    accountsTable,
    { name: 'idx_bad_order', columns: ['opened_at', 'status'], columnDirections: ['DESC', 'ASC'], unique: false, type: 'BTREE', whereClause: '' },
    'postgres'
  );
  assert.ok(esrHints.some((h) => h.title.includes('equality column before')));

  const hashHints = analyzeCompositeIndexDraft(
    accountsTable,
    { name: 'idx_hash_uq', columns: ['notes'], columnDirections: ['ASC'], unique: true, type: 'HASH', whereClause: '' },
    'mysql'
  );
  assert.ok(hashHints.some((h) => h.title.includes('UNIQUE is not supported')));
  assert.ok(hashHints.some((h) => h.title.includes('Large column')));
});
