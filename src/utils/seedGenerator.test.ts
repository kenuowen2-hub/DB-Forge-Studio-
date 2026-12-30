import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleProject } from '../data/sampleProject.ts';
import {
  buildDefaultColumnConfigs,
  buildInsertSql,
  generateSeedRows,
  inferColumnSeedConfig,
  parseColumnBounds,
} from './seedGenerator.ts';

function makeSeededRng(seed = 42): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

test('parseColumnBounds extracts numeric min, max, and exact length', () => {
  const b1 = parseColumnBounds('amount', ['amount > 0', 'amount <= 500']);
  assert.ok(b1.min !== undefined && b1.min > 0);
  assert.equal(b1.max, 500);

  const b2 = parseColumnBounds('country_code', ['LENGTH(country_code) = 2']);
  assert.equal(b2.exactLength, 2);
});

test('inferColumnSeedConfig detects Faker rules for names, emails, dates, and FKs', () => {
  const project = createSampleProject();
  const customers = project.schema.tables.find((t) => t.name === 'customers')!;
  const accounts = project.schema.tables.find((t) => t.name === 'accounts')!;

  const cfgMap = buildDefaultColumnConfigs(project.schema, customers);
  assert.equal(cfgMap.email.rule, 'internet_email');
  assert.equal(cfgMap.country_code.rule, 'location_countryCode');
  assert.equal(cfgMap.created_at.rule, 'date_recent');

  const fkCol = accounts.columns.find((c) => c.name === 'customer_id')!;
  assert.equal(inferColumnSeedConfig(project.schema, accounts, fkCol).rule, 'fk_reference');
});

test('generateSeedRows is deterministic with the same Faker seed', () => {
  const project = createSampleProject();
  const customers = project.schema.tables.find((t) => t.name === 'customers')!;

  const runA = generateSeedRows(project.schema, customers, project.sampleRows, 5, {
    mode: 'replace',
    seed: 202612,
    locale: 'en',
  });
  const runB = generateSeedRows(project.schema, customers, project.sampleRows, 5, {
    mode: 'replace',
    seed: 202612,
    locale: 'en',
  });
  const runC = generateSeedRows(project.schema, customers, project.sampleRows, 5, {
    mode: 'replace',
    seed: 999999,
    locale: 'en',
  });

  assert.deepEqual(runA.rows, runB.rows);
  assert.notDeepEqual(runA.rows, runC.rows);
  assert.ok(String(runA.rows[0].email).includes('@'));
});

test('generateSeedRows enforces FK referential integrity, round-robin, enums, uniqueness, and checks', () => {
  const project = createSampleProject();
  const accountsTbl = project.schema.tables.find((t) => t.name === 'accounts')!;
  const customerIds = project.sampleRows.customers.map((c) => c.id);
  const customerIdSet = new Set(customerIds);
  const statusEnum = new Set(
    project.schema.enums.find((e) => e.name === 'account_status')!.values
  );

  const res = generateSeedRows(project.schema, accountsTbl, project.sampleRows, 20, {
    mode: 'append',
    seed: 12345,
    fkStrategy: 'round_robin',
  });

  assert.equal(res.rows.length, 20);
  assert.equal(res.warnings.length, 0);

  const seenIds = new Set(project.sampleRows.accounts.map((r) => r.id));
  const seenNumbers = new Set(project.sampleRows.accounts.map((r) => r.account_number));

  res.rows.forEach((row, idx) => {
    assert.ok(!seenIds.has(row.id), 'auto-increment PK must not collide with existing rows');
    seenIds.add(row.id);

    assert.ok(customerIdSet.has(row.customer_id), 'FK must reference existing customer id');
    assert.equal(row.customer_id, customerIds[idx % customerIds.length], 'round-robin should cycle parent IDs');
    assert.ok(statusEnum.has(String(row.status)), 'Enum column must pick valid enum value');
    assert.ok(Number(row.balance) >= 0, 'balance CHECK >= 0 must hold');
    assert.ok(!seenNumbers.has(row.account_number), 'unique account_number must be unique');
    seenNumbers.add(row.account_number);
  });
});

test('generateSeedRows warns and sets NULL when nullable FK parent table is empty', () => {
  const project = createSampleProject();
  const auditTbl = project.schema.tables.find((t) => t.name === 'audit_logs')!;
  const res = generateSeedRows(
    project.schema,
    auditTbl,
    { ...project.sampleRows, users: [] },
    5,
    { mode: 'replace', rng: makeSeededRng(7) }
  );

  assert.equal(res.rows.length, 5);
  assert.ok(res.warnings.length >= 1);
  assert.ok(res.missingParentTables.includes('users'));
  for (const row of res.rows) {
    assert.equal(row.actor_user_id, null);
  }
});

test('generateSeedRows respects column overrides (date_between, constant, nullPercent) and buildInsertSql', () => {
  const project = createSampleProject();
  const customers = project.schema.tables.find((t) => t.name === 'customers')!;
  const configs = buildDefaultColumnConfigs(project.schema, customers);
  configs.full_name = { rule: 'person_fullName', nullPercent: 0 };
  configs.country_code = { rule: 'constant', constantValue: 'DE', nullPercent: 0 };
  configs.created_at = {
    rule: 'date_between',
    dateFrom: '2026-01-01',
    dateTo: '2026-01-31',
    nullPercent: 0,
  };

  const res = generateSeedRows(project.schema, customers, project.sampleRows, 6, {
    mode: 'replace',
    seed: 777,
    locale: 'de',
    columnConfigs: configs,
  });

  for (const row of res.rows) {
    assert.equal(row.country_code, 'DE');
    assert.ok(String(row.created_at).startsWith('2026-01-'));
  }

  const sql = buildInsertSql('postgres', customers, res.rows);
  assert.ok(sql.includes('INSERT INTO "customers"'));
  assert.equal(sql.split('\n').length, 6);
});
