import assert from 'node:assert/strict';
import test from 'node:test';
import type { ConnectionProfile, DatabaseProject } from '../types/schema';
import {
  assessDestructiveSql,
  buildSafeCsv,
  checkConnectionSecurityWarnings,
  escapeCsvCell,
  escapeHtml,
  isLocalHost,
  neutralizeFormulaCell,
  sanitizeProjectForStorage,
  stripConnectionSecrets,
} from './securityHelpers';

test('neutralizeFormulaCell neutralizes spreadsheet formula prefixes and preserves negative numbers', () => {
  assert.equal(neutralizeFormulaCell(null), '');
  assert.equal(neutralizeFormulaCell(undefined), '');
  assert.equal(neutralizeFormulaCell(''), '');
  assert.equal(neutralizeFormulaCell('hello'), 'hello');
  assert.equal(neutralizeFormulaCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(neutralizeFormulaCell('+cmd|"/C calc"!A0'), "'+cmd|\"/C calc\"!A0");
  assert.equal(neutralizeFormulaCell('@SUM(1,2)'), "'@SUM(1,2)");
  assert.equal(neutralizeFormulaCell('\t=1+1'), "'\t=1+1");
  assert.equal(neutralizeFormulaCell('\r=1+1'), "'\r=1+1");
  assert.equal(neutralizeFormulaCell('-42'), '-42');
  assert.equal(neutralizeFormulaCell('-3.14'), '-3.14');
  assert.equal(neutralizeFormulaCell('-1+1'), "'-1+1");
});

test('escapeCsvCell and buildSafeCsv quote special characters and neutralize formulas', () => {
  assert.equal(escapeCsvCell('a,b'), '"a,b"');
  assert.equal(escapeCsvCell('say "hi"'), '"say ""hi"""');
  assert.equal(escapeCsvCell('line1\nline2'), '"line1\nline2"');
  assert.equal(escapeCsvCell('=1+1,2'), `"'=1+1,2"`);

  const csv = buildSafeCsv(
    ['name', 'note'],
    [
      { name: 'Alice', note: '=HYPERLINK("https://evil.example","click")' },
      { name: 'Bob', note: 'Regular, "safe" note' },
    ]
  );
  assert.equal(
    csv,
    [
      'name,note',
      'Alice,"\'=HYPERLINK(""https://evil.example"",""click"")"',
      'Bob,"Regular, ""safe"" note"',
    ].join('\n')
  );
});

test('escapeHtml escapes HTML special characters to prevent markup injection', () => {
  assert.equal(
    escapeHtml(`<script>alert("xss" & '1')</script>`),
    '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;'
  );
});

test('stripConnectionSecrets and sanitizeProjectForStorage clear plaintext passwords', () => {
  const conn: ConnectionProfile = {
    id: 'c1',
    name: 'Prod DB',
    engine: 'postgres',
    host: 'db.example.com',
    port: 5432,
    database: 'app',
    username: 'postgres',
    password: 'super-secret-password',
    ssl: true,
    sshTunnel: false,
    readOnly: true,
  };
  const stripped = stripConnectionSecrets([conn]);
  assert.equal(stripped[0].password, '');
  assert.equal(conn.password, 'super-secret-password');

  const fakeProject: DatabaseProject = {
    version: '1.0.0',
    id: 'p1',
    name: 'Test',
    dialect: 'postgres',
    updatedAt: '2026-12-30T00:00:00.000Z',
    schema: { tables: [], foreignKeys: [], views: [], enums: [], groups: [] },
    sampleRows: {},
    snapshots: [],
    savedQueries: [],
    connections: [conn],
  };

  const sanitized = sanitizeProjectForStorage(fakeProject, false);
  assert.equal(sanitized.connections[0].password, '');
  assert.equal(fakeProject.connections[0].password, 'super-secret-password');
});

test('isLocalHost and checkConnectionSecurityWarnings detect risky configs', () => {
  assert.equal(isLocalHost('localhost'), true);
  assert.equal(isLocalHost('127.0.0.1'), true);
  assert.equal(isLocalHost('::1'), true);
  assert.equal(isLocalHost('app.local'), true);
  assert.equal(isLocalHost('db.prod.example.com'), false);

  const riskyWarnings = checkConnectionSecurityWarnings({
    id: 'c1',
    name: 'Production Primary',
    group: 'Prod',
    engine: 'postgres',
    host: 'db.prod.example.com',
    port: 5432,
    database: 'app',
    username: 'root',
    password: '',
    ssl: false,
    sshTunnel: false,
    readOnly: false,
  });
  assert.equal(riskyWarnings.length, 3);

  const sqliteWarnings = checkConnectionSecurityWarnings({
    id: 'c2',
    name: 'Local SQLite',
    engine: 'sqlite',
    host: '',
    port: 0,
    database: 'local.db',
    username: 'root',
    password: '',
    ssl: false,
    sshTunnel: false,
    readOnly: false,
  });
  assert.equal(sqliteWarnings.length, 0);
});

test('assessDestructiveSql catches real destructive SQL and ignores strings/comments', () => {
  assert.equal(
    assessDestructiveSql("SELECT 'DROP TABLE users' AS txt; -- DELETE FROM orders").isDestructive,
    false
  );
  assert.equal(
    assessDestructiveSql('/* TRUNCATE users */ SELECT * FROM users;').isDestructive,
    false
  );
  assert.equal(
    assessDestructiveSql('DELETE FROM users WHERE id = 1;').isDestructive,
    false
  );
  assert.equal(
    assessDestructiveSql('UPDATE users SET active = false WHERE id = 2;').isDestructive,
    false
  );

  assert.equal(assessDestructiveSql('DROP TABLE users;').isDestructive, true);
  assert.equal(assessDestructiveSql('TRUNCATE TABLE orders;').isDestructive, true);
  assert.equal(assessDestructiveSql('ALTER TABLE users DROP COLUMN email;').isDestructive, true);
  assert.equal(assessDestructiveSql('DELETE FROM users;').isDestructive, true);
  assert.equal(assessDestructiveSql("UPDATE users SET role = 'guest';").isDestructive, true);
});
