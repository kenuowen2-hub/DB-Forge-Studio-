import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import {
  classifySqlStatement,
  hasMultipleStatements,
  isAllowedSenderUrl,
  isAllowedSqlitePath,
  isReadOnlySqlAllowed,
  sanitizeDbError,
  serializeCellValue,
  validateIpcProfile,
  validateIpcQueryRequest,
} from './security';

const baseProfile = {
  id: 'conn_1',
  name: 'Local Postgres',
  engine: 'postgres',
  host: 'localhost',
  port: 5432,
  database: 'ledger',
  username: 'app_user',
  password: 'super_secret_password',
  ssl: true,
  sshTunnel: false,
  readOnly: true,
};

test('validateIpcProfile accepts supported engines and defaults readOnly to true', () => {
  const res = validateIpcProfile({ ...baseProfile, readOnly: undefined });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.profile.readOnly, true);
    assert.equal(res.profile.port, 5432);
  }
});

test('validateIpcProfile rejects unsupported engines and invalid ports', () => {
  const badEngine = validateIpcProfile({ ...baseProfile, engine: 'redis' });
  assert.equal(badEngine.ok, false);

  const badPort = validateIpcProfile({ ...baseProfile, port: 99999 });
  assert.equal(badPort.ok, false);

  const badHost = validateIpcProfile({ ...baseProfile, host: 'bad host' });
  assert.equal(badHost.ok, false);
});

test('validateIpcQueryRequest clamps bounds and rejects non-primitive params', () => {
  const okRes = validateIpcQueryRequest({
    profile: baseProfile,
    sql: 'SELECT * FROM users WHERE id = $1',
    params: [42],
    maxRows: 999999,
    timeoutMs: 10,
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.request.maxRows, 5000);
    assert.equal(okRes.request.timeoutMs, 1000);
  }

  const badParams = validateIpcQueryRequest({
    profile: baseProfile,
    sql: 'SELECT 1',
    params: [{ $gt: '' }],
  });
  assert.equal(badParams.ok, false);
});

test('hasMultipleStatements ignores semicolons inside quotes and comments', () => {
  assert.equal(hasMultipleStatements("SELECT 'a;b' AS txt; -- trailing comment"), false);
  assert.equal(hasMultipleStatements('SELECT 1 /* ; */;'), false);
  assert.equal(hasMultipleStatements('SELECT 1; DROP TABLE users;'), true);
});

test('isReadOnlySqlAllowed blocks mutating and sneaky SQL while allowing safe reads', () => {
  assert.equal(isReadOnlySqlAllowed('SELECT id, name FROM users WHERE status = \'DELETE\'').allowed, true);
  assert.equal(isReadOnlySqlAllowed('WITH cte AS (SELECT 1 AS x) SELECT * FROM cte').allowed, true);
  assert.equal(isReadOnlySqlAllowed('PRAGMA table_info(users)').allowed, true);

  assert.equal(isReadOnlySqlAllowed('DELETE FROM users WHERE id = 1').allowed, false);
  assert.equal(isReadOnlySqlAllowed('/* note */ DROP TABLE accounts').allowed, false);
  assert.equal(isReadOnlySqlAllowed('SELECT * INTO backup_tbl FROM users').allowed, false);
  assert.equal(isReadOnlySqlAllowed('PRAGMA user_version = 2').allowed, false);
  assert.equal(isReadOnlySqlAllowed('WITH d AS (DELETE FROM users RETURNING *) SELECT * FROM d').allowed, false);
});

test('classifySqlStatement identifies leading statement types even with comments', () => {
  assert.equal(classifySqlStatement('-- lead\nSELECT * FROM t'), 'SELECT');
  assert.equal(classifySqlStatement('INSERT INTO t VALUES (1)'), 'INSERT');
  assert.equal(classifySqlStatement('UPDATE t SET a = 1'), 'UPDATE');
  assert.equal(classifySqlStatement('DELETE FROM t'), 'DELETE');
  assert.equal(classifySqlStatement('CREATE TABLE t (id INT)'), 'DDL');
});

test('isAllowedSqlitePath enforces memory, userData confinement, and explicit approvals', () => {
  const userData = path.resolve('/tmp/dbforge-userdata');
  const inside = path.join(userData, 'local.sqlite');
  const outside = path.resolve('/tmp/other/app.db');
  const traversal = path.join(userData, '..', 'unapproved', 'app.db');
  const approved = new Set([outside]);

  assert.equal(isAllowedSqlitePath(':memory:', userData, approved).allowed, true);
  assert.equal(isAllowedSqlitePath(inside, userData, approved).allowed, true);
  assert.equal(isAllowedSqlitePath(outside, userData, approved).allowed, true);
  assert.equal(isAllowedSqlitePath(traversal, userData, approved).allowed, false);
  assert.equal(isAllowedSqlitePath(path.join(userData, 'notes.txt'), userData, approved).allowed, false);
  assert.equal(isAllowedSqlitePath('bad\0path.db', userData, approved).allowed, false);
});

test('isAllowedSenderUrl restricts IPC to file:// or configured dev origin', () => {
  assert.equal(isAllowedSenderUrl('file:///C:/Program%20Files/DBForge/index.html'), true);
  assert.equal(isAllowedSenderUrl('http://localhost:3000/', 'http://localhost:3000'), true);
  assert.equal(isAllowedSenderUrl('http://evil.example.com/', 'http://localhost:3000'), false);
  assert.equal(isAllowedSenderUrl('https://localhost:3000/', 'http://localhost:3000'), false);
});

test('sanitizeDbError strips credentials and explicit passwords', () => {
  const raw = new Error(
    'Failed connecting to postgres://admin:myPass123@db.local:5432/app using super_secret_password'
  );
  const clean = sanitizeDbError(raw, ['super_secret_password']);
  assert.equal(clean.includes('myPass123'), false);
  assert.equal(clean.includes('super_secret_password'), false);
  assert.equal(clean.includes('********'), true);
});

test('serializeCellValue handles bigint, dates, buffers, and plain values', () => {
  assert.equal(serializeCellValue(123n), '123');
  assert.equal(serializeCellValue(new Date('2026-01-02T03:04:05.000Z')), '2026-01-02T03:04:05.000Z');
  assert.equal(serializeCellValue(Buffer.from([1, 2, 3])), '<BLOB 3B>');
  assert.equal(serializeCellValue({ ok: true }), '{"ok":true}');
  assert.equal(serializeCellValue(undefined), null);
});
