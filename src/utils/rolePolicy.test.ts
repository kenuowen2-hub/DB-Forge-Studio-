import assert from 'node:assert/strict';
import test from 'node:test';
import { WORKSPACE_ROLE_POLICIES, generateDbGrantSql } from './rolePolicy';

test('WORKSPACE_ROLE_POLICIES enforces least-privilege permissions matrix', () => {
  const { admin, editor, analyst, viewer } = WORKSPACE_ROLE_POLICIES;

  assert.equal(admin.canEditSchema, true);
  assert.equal(admin.canEditRows, true);
  assert.equal(admin.canRunWriteSql, true);
  assert.equal(admin.canRunDestructive, true);
  assert.equal(admin.canManageConnections, true);

  assert.equal(editor.canEditSchema, true);
  assert.equal(editor.canEditRows, true);
  assert.equal(editor.canRunWriteSql, true);
  assert.equal(editor.canRunDestructive, false);
  assert.equal(editor.canManageConnections, false);

  for (const ro of [analyst, viewer]) {
    assert.equal(ro.canEditSchema, false);
    assert.equal(ro.canEditRows, false);
    assert.equal(ro.canRunWriteSql, false);
    assert.equal(ro.canRunDestructive, false);
    assert.equal(ro.canManageConnections, false);
    assert.equal(ro.canManageProjects, false);
  }
});

test('generateDbGrantSql emits dialect-appropriate SQL and sanitizes identifiers', () => {
  const pgSql = generateDbGrantSql({
    dialect: 'postgres',
    roleName: 'reporting; DROP TABLE users;--',
    databaseName: 'shop db!',
    preset: 'readonly',
    tables: ['users', 'orders'],
  });
  assert.ok(pgSql.includes('CREATE ROLE "reporting__DROP_TABLE_users___" NOLOGIN;'));
  assert.ok(pgSql.includes('GRANT SELECT ON ALL TABLES IN SCHEMA public'));
  assert.ok(!pgSql.includes('; DROP TABLE'));

  const mysqlSql = generateDbGrantSql({
    dialect: 'mysql',
    roleName: 'app_rw',
    databaseName: 'commerce',
    preset: 'readwrite',
    tables: ['orders'],
  });
  assert.ok(mysqlSql.includes("GRANT SELECT, INSERT, UPDATE, DELETE ON `commerce`.* TO 'app_rw'@'%';"));
  assert.ok(mysqlSql.includes('FLUSH PRIVILEGES;'));

  const mssqlSql = generateDbGrantSql({
    dialect: 'mssql',
    roleName: 'bi_reader',
    databaseName: 'analytics',
    preset: 'readonly',
    tables: [],
  });
  assert.ok(mssqlSql.includes('ALTER ROLE db_datareader ADD MEMBER [bi_reader];'));

  const oracleSql = generateDbGrantSql({
    dialect: 'oracle',
    roleName: 'ops_rw',
    databaseName: 'erp',
    preset: 'readwrite',
    tables: ['invoices'],
  });
  assert.ok(oracleSql.includes('GRANT SELECT, INSERT, UPDATE, DELETE ON "invoices" TO "ops_rw";'));

  const sqliteSql = generateDbGrantSql({
    dialect: 'sqlite',
    roleName: 'local_reader',
    databaseName: 'local',
    preset: 'readonly',
    tables: ['notes'],
  });
  assert.ok(sqliteSql.includes('SQLite does not support server-level GRANT/REVOKE roles.'));
});
