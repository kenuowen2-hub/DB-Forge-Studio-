import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyColumnMapping,
  buildDefaultColumnMapping,
  parseCsvRecords,
  parseJsonRecords,
} from './dataImport.ts';
import type { SchemaTable } from '../types/schema.ts';

const SAMPLE_TABLE: SchemaTable = {
  id: 't_users',
  name: 'users',
  x: 0,
  y: 0,
  columns: [
    { id: 'c1', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
    { id: 'c2', name: 'full_name', type: 'VARCHAR', length: '120', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
    { id: 'c3', name: 'balance', type: 'DECIMAL', length: '12,2', primaryKey: false, autoIncrement: false, notNull: false, unique: false },
    { id: 'c4', name: 'is_active', type: 'BOOLEAN', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
  ],
  indexes: [],
  uniqueConstraints: [],
  checks: [],
};

test('parseCsvRecords handles quoted commas, escaped quotes, and CRLF', () => {
  const csv = 'id,full name,balance,is_active\r\n1,"Ada ""Lovelace"", Jr.","$1,250.50",yes\r\n2,Bob,NULL,0';
  const parsed = parseCsvRecords(csv);
  assert.equal(parsed.format, 'csv');
  assert.deepEqual(parsed.headers, ['id', 'full name', 'balance', 'is_active']);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0]['full name'], 'Ada "Lovelace", Jr.');
  assert.equal(parsed.rows[0]['balance'], '$1,250.50');
});

test('parseJsonRecords handles arrays and wrapped { data: [...] } payloads', () => {
  const parsed = parseJsonRecords(
    JSON.stringify({ data: [{ id: 10, full_name: 'Grace', is_active: true }] })
  );
  assert.equal(parsed.format, 'json');
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].full_name, 'Grace');
});

test('buildDefaultColumnMapping and applyColumnMapping coerce column types accurately', () => {
  const parsed = parseCsvRecords('id,Full Name,balance,is_active\n42,Alan Turing,"$99.25",true\nNULL,NULL,NULL,NULL');
  const mapping = buildDefaultColumnMapping(parsed.headers, SAMPLE_TABLE);
  assert.equal(mapping['Full Name'], 'full_name');
  const result = applyColumnMapping(parsed, SAMPLE_TABLE, mapping);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].id, 42);
  assert.equal(result.rows[0].balance, 99.25);
  assert.equal(result.rows[0].is_active, true);
  assert.equal(result.skippedEmptyCount, 1);
});
