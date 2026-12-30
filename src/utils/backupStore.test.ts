import assert from 'node:assert/strict';
import test from 'node:test';
import type { DatabaseProject } from '../types/schema';
import {
  BACKUPS_STORAGE_KEY,
  MAX_BACKUPS,
  appendBackup,
  createBackupRecord,
  loadBackupsFromStorage,
  saveBackupsToStorage,
} from './backupStore';

function makeProject(): DatabaseProject {
  return {
    version: '1.0.0',
    id: 'proj_test',
    name: 'Test Project',
    description: 'Unit test DB',
    dialect: 'postgres',
    updatedAt: '2026-12-30T00:00:00.000Z',
    schema: {
      tables: [
        {
          id: 't1',
          name: 'users',
          x: 0,
          y: 0,
          columns: [
            {
              id: 'c1',
              name: 'id',
              type: 'INT',
              primaryKey: true,
              notNull: true,
              unique: true,
              autoIncrement: true,
            },
          ],
          indexes: [],
          uniqueConstraints: [],
          checks: [],
        },
      ],
      foreignKeys: [],
      views: [],
      enums: [],
      groups: [],
    },
    sampleRows: {
      users: [{ id: 1 }, { id: 2 }],
    },
    savedQueries: [],
    snapshots: [],
    connections: [
      {
        id: 'conn_1',
        name: 'Primary',
        engine: 'postgres',
        host: 'localhost',
        port: 5432,
        database: 'testdb',
        username: 'app_user',
        password: 'plain-text-password-never-save',
        ssl: true,
        sshTunnel: false,
        readOnly: false,
      },
    ],
  };
}

test('createBackupRecord strips plaintext passwords and computes table/row counts', () => {
  const proj = makeProject();
  const bak = createBackupRecord(proj, 'manual', '2026-12-30T10:00:00.000Z');
  assert.equal(bak.reason, 'manual');
  assert.equal(bak.tableCount, 1);
  assert.equal(bak.rowCount, 2);
  assert.equal(bak.createdAt, '2026-12-30T10:00:00.000Z');
  assert.equal(bak.snapshot.connections[0].password, '');
  // Original in-memory project remains untouched
  assert.equal(proj.connections[0].password, 'plain-text-password-never-save');
});

test('appendBackup prepends newest backup and enforces MAX_BACKUPS cap', () => {
  const proj = makeProject();
  let list = [] as ReturnType<typeof createBackupRecord>[];
  for (let i = 0; i < MAX_BACKUPS + 4; i++) {
    list = appendBackup(
      list,
      createBackupRecord(proj, 'auto', `2026-12-30T00:${String(i).padStart(2, '0')}:00.000Z`)
    );
  }
  assert.equal(list.length, MAX_BACKUPS);
  assert.equal(list[0].createdAt, `2026-12-30T00:${String(MAX_BACKUPS + 3).padStart(2, '0')}:00.000Z`);
});

test('saveBackupsToStorage and loadBackupsFromStorage round-trip with stubbed localStorage', () => {
  const store = new Map<string, string>();
  const original = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  });

  try {
    const bak = createBackupRecord(makeProject(), 'manual', '2026-12-30T12:00:00.000Z');
    assert.equal(saveBackupsToStorage([bak]), true);
    assert.equal(store.has(BACKUPS_STORAGE_KEY), true);
    const loaded = loadBackupsFromStorage();
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].id, bak.id);
    assert.equal(loaded[0].snapshot.connections[0].password, '');

    // Corrupted JSON falls back cleanly to empty array
    store.set(BACKUPS_STORAGE_KEY, '{not-json');
    assert.deepEqual(loadBackupsFromStorage(), []);
  } finally {
    if (original === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: original,
      });
    }
  }
});
