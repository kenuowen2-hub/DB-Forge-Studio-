import assert from 'node:assert/strict';
import test from 'node:test';
import type { DatabaseProject } from '../types/schema';
import { compileHtmlDocs, compileMarkdownDocs } from './docGenerator';

function makeDocProject(): DatabaseProject {
  return {
    version: '1.0.0',
    id: 'doc_proj',
    name: 'Shop <script>alert(1)</script>',
    description: 'Docs for "E-Commerce" & <img src=x onerror=alert(2)>',
    dialect: 'postgres',
    updatedAt: '2026-12-30T00:00:00.000Z',
    schema: {
      tables: [
        {
          id: 't_users',
          name: 'users',
          comment: 'Accounts <b>bold</b>',
          x: 0,
          y: 0,
          columns: [
            {
              id: 'c_id',
              name: 'id',
              type: 'INT',
              primaryKey: true,
              notNull: true,
              unique: true,
              autoIncrement: true,
            },
            {
              id: 'c_email',
              name: 'email',
              type: 'VARCHAR',
              length: '255',
              primaryKey: false,
              notNull: true,
              unique: true,
              autoIncrement: false,
              comment: '<script>evil()</script>',
            },
          ],
          indexes: [
            { id: 'idx_1', name: 'idx_users_email', columns: ['email'], unique: true },
          ],
          uniqueConstraints: [],
          checks: [
            { id: 'chk_1', name: 'chk_email_len', expression: 'length(email) > 3' },
          ],
        },
        {
          id: 't_orders',
          name: 'orders',
          x: 200,
          y: 0,
          columns: [
            {
              id: 'c_oid',
              name: 'id',
              type: 'INT',
              primaryKey: true,
              notNull: true,
              unique: true,
              autoIncrement: true,
            },
            {
              id: 'c_uid',
              name: 'user_id',
              type: 'INT',
              primaryKey: false,
              notNull: true,
              unique: false,
              autoIncrement: false,
            },
          ],
          indexes: [],
          uniqueConstraints: [],
          checks: [],
        },
      ],
      foreignKeys: [
        {
          id: 'fk_1',
          name: 'fk_orders_user',
          sourceTableId: 't_orders',
          sourceColumn: 'user_id',
          targetTableId: 't_users',
          targetColumn: 'id',
          cardinality: '1:N',
          onDelete: 'CASCADE',
          onUpdate: 'NO ACTION',
        },
      ],
      views: [
        {
          id: 'v_1',
          name: 'active_users',
          comment: 'Filtered <svg onload=alert(3)>',
          query: "SELECT * FROM users WHERE email LIKE '%@example.com';",
        },
      ],
      enums: [{ id: 'e_1', name: 'order_status', values: ['pending', 'paid'] }],
      groups: [],
    },
    sampleRows: {
      users: [{ id: 1, email: 'a@example.com' }],
    },
    savedQueries: [],
    snapshots: [],
    connections: [],
  };
}

test('compileMarkdownDocs includes tables, indexes, checks, relationships, views, and enums', () => {
  const md = compileMarkdownDocs(makeDocProject());
  assert.ok(md.includes('### `users`'));
  assert.ok(md.includes('| `email` | `VARCHAR(255)` | UQ | NO |'));
  assert.ok(md.includes('`idx_users_email` (email) · UNIQUE'));
  assert.ok(md.includes('`chk_email_len`: `length(email) > 3`'));
  assert.ok(md.includes('`orders.user_id` | `users.id` | 1:N | CASCADE | NO ACTION'));
  assert.ok(md.includes('### `active_users`'));
  assert.ok(md.includes('**`order_status`**: `pending`, `paid`'));
});

test('compileHtmlDocs escapes untrusted HTML/scripts in project, table, column, and view metadata', () => {
  const html = compileHtmlDocs(makeDocProject());
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(!html.includes('<script>evil()</script>'));
  assert.ok(!html.includes('<img src=x onerror=alert(2)>'));
  assert.ok(!html.includes('<svg onload=alert(3)>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;script&gt;evil()&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(2)&gt;'));
  assert.ok(html.includes('&lt;svg onload=alert(3)&gt;'));
  assert.ok(html.includes('<code>orders.user_id</code>'));
});
