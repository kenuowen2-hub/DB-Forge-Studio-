import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSchemaSvg, computePngDimensions } from './erdExport.ts';
import type { CanonicalSchema } from '../types/schema.ts';

const baseSchema: CanonicalSchema = {
  tables: [
    {
      id: 't1',
      name: 'users',
      x: 40,
      y: 60,
      columns: [
        { id: 'c1', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
        { id: 'c2', name: 'email', type: 'VARCHAR', length: '180', primaryKey: false, autoIncrement: false, notNull: true, unique: true },
      ],
      indexes: [{ id: 'i1', name: 'idx_email', columns: ['email'], unique: true }],
      uniqueConstraints: [],
      checks: [],
    },
    {
      id: 't2',
      name: 'orders',
      x: 420,
      y: 80,
      columns: [
        { id: 'c3', name: 'id', type: 'BIGINT', primaryKey: true, autoIncrement: true, notNull: true, unique: true },
        { id: 'c4', name: 'user_id', type: 'BIGINT', primaryKey: false, autoIncrement: false, notNull: true, unique: false },
      ],
      indexes: [],
      uniqueConstraints: [],
      checks: [],
    },
  ],
  foreignKeys: [
    {
      id: 'fk1',
      name: 'fk_orders_user',
      sourceTableId: 't2',
      sourceColumn: 'user_id',
      targetTableId: 't1',
      targetColumn: 'id',
      cardinality: '1:N',
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
  ],
  enums: [],
  views: [],
  groups: [
    { id: 'g1', name: 'Core & Identity', x: 10, y: 20, width: 320, height: 220, color: '#3B82F6' },
  ],
};

test('compileSchemaSvg exports valid SVG with groups, foreign keys, and escaped labels', () => {
  const out = compileSchemaSvg(baseSchema, 'Demo <Shop>');
  assert.ok(out.svg.startsWith('<svg '));
  assert.ok(out.svg.endsWith('</svg>'));
  assert.ok(out.svg.includes('Demo &lt;Shop&gt;'));
  assert.ok(out.svg.includes('Core &amp; Identity'));
  assert.ok(out.svg.includes('1:N'));
  assert.ok(out.svg.includes('orders'));
  assert.ok(out.svg.includes('users'));
  assert.ok(out.width > 480 && out.height > 300);
});

test('compileSchemaSvg respects light/transparent themes and toggles', () => {
  const light = compileSchemaSvg(baseSchema, 'Light ER', {
    theme: 'light',
    showGrid: false,
    showCardinality: false,
    showColumnTypes: false,
    showHeader: false,
    showGroups: false,
    padding: 32,
  });
  assert.equal(light.theme, 'light');
  assert.ok(light.svg.includes('#F8FAFC'));
  assert.ok(!light.svg.includes('id="dotGrid"'));
  assert.ok(!light.svg.includes('Core &amp; Identity'));
  assert.ok(!light.svg.includes('VARCHAR(180)'));
  assert.ok(!light.svg.includes('Light ER'));

  const transparent = compileSchemaSvg(baseSchema, 'Trans', { theme: 'transparent' });
  assert.equal(transparent.theme, 'transparent');
  assert.ok(!transparent.svg.includes('fill="#0B0E14"/><defs>'));
});

test('computePngDimensions clamps extreme canvas sizes safely', () => {
  assert.deepEqual(computePngDimensions({ width: 1000, height: 500 }, 3), {
    width: 3000,
    height: 1500,
    effectiveScale: 3,
  });
  const clamped = computePngDimensions({ width: 4000, height: 2000 }, 4);
  assert.ok(clamped.width <= 8192);
  assert.ok(clamped.effectiveScale < 4);
});
