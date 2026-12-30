import {
  fakerDE,
  fakerEN,
  fakerES,
  fakerFR,
  fakerJA,
  type Faker,
} from '@faker-js/faker';
import { quoteIdent } from '../compilers/sqlCompiler';
import type {
  CanonicalSchema,
  ForeignKey,
  RowRecord,
  SchemaColumn,
  SchemaTable,
  SqlDialect,
} from '../types/schema';

export type FakerLocaleId = 'en' | 'de' | 'fr' | 'es' | 'ja';

export interface FakerLocaleMeta {
  id: FakerLocaleId;
  label: string;
}

export const FAKER_LOCALES: FakerLocaleMeta[] = [
  { id: 'en', label: 'English (US)' },
  { id: 'de', label: 'Deutsch (DE)' },
  { id: 'fr', label: 'Français (FR)' },
  { id: 'es', label: 'Español (ES)' },
  { id: 'ja', label: '日本語 (JP)' },
];

const LOCALE_INSTANCES: Record<FakerLocaleId, Faker> = {
  en: fakerEN,
  de: fakerDE,
  fr: fakerFR,
  es: fakerES,
  ja: fakerJA,
};

export type FakerRuleId =
  | 'auto_increment'
  | 'fk_reference'
  | 'enum_value'
  | 'string_uuid'
  | 'person_fullName'
  | 'person_firstName'
  | 'person_lastName'
  | 'person_jobTitle'
  | 'internet_email'
  | 'internet_username'
  | 'internet_url'
  | 'internet_ipv4'
  | 'phone_number'
  | 'company_name'
  | 'commerce_productName'
  | 'commerce_department'
  | 'commerce_price'
  | 'commerce_sku'
  | 'finance_accountNumber'
  | 'finance_currencyCode'
  | 'finance_amount'
  | 'location_streetAddress'
  | 'location_city'
  | 'location_country'
  | 'location_countryCode'
  | 'location_zipCode'
  | 'date_recent'
  | 'date_past'
  | 'date_future'
  | 'date_birthdate'
  | 'date_between'
  | 'number_int'
  | 'number_float'
  | 'datatype_boolean'
  | 'lorem_sentence'
  | 'lorem_word'
  | 'lorem_slug'
  | 'json_object'
  | 'constant';

export interface FakerRuleMeta {
  id: FakerRuleId;
  label: string;
  group: 'Keys & Relations' | 'Person & Internet' | 'Company & Finance' | 'Location' | 'Dates' | 'Values & Text';
}

export const FAKER_RULES: FakerRuleMeta[] = [
  { id: 'auto_increment', label: 'Sequential ID', group: 'Keys & Relations' },
  { id: 'fk_reference', label: 'Foreign Key', group: 'Keys & Relations' },
  { id: 'enum_value', label: 'Schema Enum', group: 'Keys & Relations' },
  { id: 'string_uuid', label: 'string.uuid', group: 'Keys & Relations' },

  { id: 'person_fullName', label: 'person.fullName', group: 'Person & Internet' },
  { id: 'person_firstName', label: 'person.firstName', group: 'Person & Internet' },
  { id: 'person_lastName', label: 'person.lastName', group: 'Person & Internet' },
  { id: 'person_jobTitle', label: 'person.jobTitle', group: 'Person & Internet' },
  { id: 'internet_email', label: 'internet.email', group: 'Person & Internet' },
  { id: 'internet_username', label: 'internet.username', group: 'Person & Internet' },
  { id: 'internet_url', label: 'internet.url', group: 'Person & Internet' },
  { id: 'internet_ipv4', label: 'internet.ipv4', group: 'Person & Internet' },
  { id: 'phone_number', label: 'phone.number', group: 'Person & Internet' },

  { id: 'company_name', label: 'company.name', group: 'Company & Finance' },
  { id: 'commerce_productName', label: 'commerce.productName', group: 'Company & Finance' },
  { id: 'commerce_department', label: 'commerce.department', group: 'Company & Finance' },
  { id: 'commerce_price', label: 'commerce.price', group: 'Company & Finance' },
  { id: 'commerce_sku', label: 'SKU / Reference Code', group: 'Company & Finance' },
  { id: 'finance_accountNumber', label: 'finance.accountNumber', group: 'Company & Finance' },
  { id: 'finance_currencyCode', label: 'finance.currencyCode', group: 'Company & Finance' },
  { id: 'finance_amount', label: 'finance.amount', group: 'Company & Finance' },

  { id: 'location_streetAddress', label: 'location.streetAddress', group: 'Location' },
  { id: 'location_city', label: 'location.city', group: 'Location' },
  { id: 'location_country', label: 'location.country', group: 'Location' },
  { id: 'location_countryCode', label: 'location.countryCode', group: 'Location' },
  { id: 'location_zipCode', label: 'location.zipCode', group: 'Location' },

  { id: 'date_recent', label: 'date.recent', group: 'Dates' },
  { id: 'date_past', label: 'date.past (2y)', group: 'Dates' },
  { id: 'date_future', label: 'date.future (1y)', group: 'Dates' },
  { id: 'date_birthdate', label: 'date.birthdate', group: 'Dates' },
  { id: 'date_between', label: 'date.between', group: 'Dates' },

  { id: 'number_int', label: 'number.int', group: 'Values & Text' },
  { id: 'number_float', label: 'number.float', group: 'Values & Text' },
  { id: 'datatype_boolean', label: 'datatype.boolean', group: 'Values & Text' },
  { id: 'lorem_sentence', label: 'lorem.sentence', group: 'Values & Text' },
  { id: 'lorem_word', label: 'lorem.word', group: 'Values & Text' },
  { id: 'lorem_slug', label: 'lorem.slug', group: 'Values & Text' },
  { id: 'json_object', label: 'JSON Metadata', group: 'Values & Text' },
  { id: 'constant', label: 'Fixed Constant', group: 'Values & Text' },
];

export interface ColumnSeedConfig {
  rule: FakerRuleId;
  nullPercent: number;
  min?: number;
  max?: number;
  dateDays?: number;
  dateFrom?: string;
  dateTo?: string;
  fkStrategy?: 'random' | 'round_robin';
  constantValue?: string;
}

export interface SeedConstraintInfo {
  columnName: string;
  kind: 'pk' | 'unique' | 'fk' | 'enum' | 'check' | 'auto';
  detail: string;
  missingParents?: boolean;
  parentTableName?: string;
}

export interface SeedGenerationResult {
  rows: RowRecord[];
  constraints: SeedConstraintInfo[];
  warnings: string[];
  missingParentTables: string[];
  seedUsed: number;
}

export interface NumericBounds {
  min?: number;
  max?: number;
  exactLength?: number;
}

const DEFAULT_REF_DATE = new Date('2026-12-29T12:00:00Z');
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CHF'];
const ROLES = ['admin', 'analyst', 'auditor', 'operator', 'viewer'];
const ACTIONS = ['CREATE', 'UPDATE', 'DELETE', 'APPROVE', 'FREEZE', 'VERIFY_KYC'];
const PROVIDERS = ['stripe', 'adyen', 'paypal', 'wire'];

export function parseColumnBounds(
  colName: string,
  expressions: string[]
): NumericBounds {
  const bounds: NumericBounds = {};
  const escaped = colName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  for (const raw of expressions) {
    if (!raw) continue;
    const expr = raw.trim();

    const lenMatch = expr.match(new RegExp(`LENGTH\\s*\\(\\s*${escaped}\\s*\\)\\s*=\\s*(\\d+)`, 'i'));
    if (lenMatch) {
      bounds.exactLength = Number(lenMatch[1]);
    }

    const gteMatch = expr.match(new RegExp(`\\b${escaped}\\s*>=\\s*(-?\\d+(?:\\.\\d+)?)`, 'i'));
    if (gteMatch) {
      const val = Number(gteMatch[1]);
      bounds.min = bounds.min === undefined ? val : Math.max(bounds.min, val);
    }

    const gtMatch = expr.match(new RegExp(`\\b${escaped}\\s*>\\s*(-?\\d+(?:\\.\\d+)?)`, 'i'));
    if (gtMatch) {
      const val = Number(gtMatch[1]) + 0.01;
      bounds.min = bounds.min === undefined ? val : Math.max(bounds.min, val);
    }

    const lteMatch = expr.match(new RegExp(`\\b${escaped}\\s*<=\\s*(-?\\d+(?:\\.\\d+)?)`, 'i'));
    if (lteMatch) {
      const val = Number(lteMatch[1]);
      bounds.max = bounds.max === undefined ? val : Math.min(bounds.max, val);
    }

    const ltMatch = expr.match(new RegExp(`\\b${escaped}\\s*<\\s*(-?\\d+(?:\\.\\d+)?)`, 'i'));
    if (ltMatch) {
      const val = Number(ltMatch[1]) - 0.01;
      bounds.max = bounds.max === undefined ? val : Math.min(bounds.max, val);
    }
  }

  return bounds;
}

function getColumnCheckExpressions(table: SchemaTable, col: SchemaColumn): string[] {
  const lower = col.name.toLowerCase();
  return [
    ...(col.checkConstraint ? [col.checkConstraint] : []),
    ...table.checks
      .map((c) => c.expression)
      .filter((e) => e.toLowerCase().includes(lower)),
  ];
}

export function inferColumnSeedConfig(
  schema: CanonicalSchema,
  table: SchemaTable,
  col: SchemaColumn
): ColumnSeedConfig {
  const lower = col.name.toLowerCase();
  const tLower = table.name.toLowerCase();
  const fk = schema.foreignKeys.find(
    (f) => f.sourceTableId === table.id && f.sourceColumn === col.name
  );
  const bounds = parseColumnBounds(col.name, getColumnCheckExpressions(table, col));

  if (col.autoIncrement || (col.primaryKey && (col.type === 'INT' || col.type === 'BIGINT'))) {
    return { rule: 'auto_increment', nullPercent: 0 };
  }
  if (fk) {
    return { rule: 'fk_reference', nullPercent: 0 };
  }
  if (col.enumName && schema.enums.some((e) => e.name === col.enumName && e.values.length > 0)) {
    return { rule: 'enum_value', nullPercent: 0 };
  }
  if (col.type === 'UUID') {
    return { rule: 'string_uuid', nullPercent: 0 };
  }
  if (col.type === 'BOOLEAN') {
    return { rule: 'datatype_boolean', nullPercent: 0 };
  }
  if (col.type === 'INT' || col.type === 'BIGINT') {
    const min =
      bounds.min !== undefined
        ? Math.ceil(bounds.min)
        : lower.includes('qty') || lower.includes('quantity') || lower.includes('seat')
        ? 1
        : 0;
    const max =
      bounds.max !== undefined
        ? Math.floor(bounds.max)
        : lower.includes('qty') || lower.includes('quantity')
        ? 25
        : lower.includes('seat')
        ? 100
        : 10000;
    return { rule: 'number_int', nullPercent: 0, min, max: Math.max(min, max) };
  }
  if (col.type === 'DECIMAL') {
    const isPrice = lower.includes('price');
    const isMoney = isPrice || lower.includes('amount') || lower.includes('balance') || lower.includes('total') || lower.includes('cost') || lower.includes('fee');
    const min = bounds.min !== undefined ? bounds.min : isMoney ? 10 : 0;
    const max =
      bounds.max !== undefined
        ? bounds.max
        : lower.includes('balance')
        ? 150000
        : isPrice
        ? 450
        : isMoney
        ? 4500
        : 1000;
    return {
      rule: isPrice ? 'commerce_price' : isMoney ? 'finance_amount' : 'number_float',
      nullPercent: 0,
      min,
      max: Math.max(min + 1, max),
    };
  }
  if (col.type === 'DATE' || col.type === 'DATETIME' || col.type === 'TIMESTAMP') {
    if (lower.includes('birth') || lower.includes('dob')) {
      return { rule: 'date_birthdate', nullPercent: 0 };
    }
    if (lower.includes('expir') || lower.includes('due') || lower.includes('scheduled') || lower.includes('next_')) {
      return { rule: 'date_future', nullPercent: 0 };
    }
    return {
      rule: 'date_recent',
      nullPercent: 0,
      dateDays: 180,
      dateFrom: '2025-01-01',
      dateTo: '2026-12-29',
    };
  }
  if (col.type === 'JSON') {
    return { rule: 'json_object', nullPercent: 0 };
  }

  // String / VARCHAR / TEXT semantic matching
  if (lower.includes('email')) return { rule: 'internet_email', nullPercent: 0 };
  if (lower.includes('username') || lower.includes('user_name') || lower === 'handle') {
    return { rule: 'internet_username', nullPercent: 0 };
  }
  if (lower.includes('phone') || lower.includes('mobile') || lower.includes('tel')) {
    return { rule: 'phone_number', nullPercent: 0 };
  }
  if (lower.includes('website') || lower.includes('url') || lower.includes('avatar')) {
    return { rule: 'internet_url', nullPercent: 0 };
  }
  if (lower.includes('ip_addr') || lower === 'ip' || lower === 'ipv4') {
    return { rule: 'internet_ipv4', nullPercent: 0 };
  }
  if (lower.includes('country_code') || (bounds.exactLength === 2 && lower.includes('country'))) {
    return { rule: 'location_countryCode', nullPercent: 0 };
  }
  if (lower === 'country') return { rule: 'location_country', nullPercent: 0 };
  if (lower.includes('city')) return { rule: 'location_city', nullPercent: 0 };
  if (lower.includes('address') || lower.includes('street')) {
    return { rule: 'location_streetAddress', nullPercent: 0 };
  }
  if (lower.includes('zip') || lower.includes('postal')) {
    return { rule: 'location_zipCode', nullPercent: 0 };
  }
  if (lower.includes('currency')) return { rule: 'finance_currencyCode', nullPercent: 0 };
  if (lower.includes('account_number') || lower.includes('iban')) {
    return { rule: 'finance_accountNumber', nullPercent: 0 };
  }
  if (lower.includes('first_name') || lower === 'firstname') {
    return { rule: 'person_firstName', nullPercent: 0 };
  }
  if (lower.includes('last_name') || lower === 'lastname' || lower.includes('surname')) {
    return { rule: 'person_lastName', nullPercent: 0 };
  }
  if (lower.includes('job') || lower.includes('position')) {
    return { rule: 'person_jobTitle', nullPercent: 0 };
  }
  if (lower.includes('company') || lower.includes('org_name') || tLower.includes('org')) {
    if (lower.includes('name') || lower.includes('company')) {
      return { rule: 'company_name', nullPercent: 0 };
    }
  }
  if (lower.includes('full_name')) return { rule: 'person_fullName', nullPercent: 0 };
  if (lower === 'name') {
    if (tLower.includes('categor') || tLower.includes('dept') || tLower.includes('department')) {
      return { rule: 'commerce_department', nullPercent: 0 };
    }
    if (tLower.includes('product') || tLower.includes('item')) {
      return { rule: 'commerce_productName', nullPercent: 0 };
    }
    if (tLower.includes('org') || tLower.includes('company') || tLower.includes('vendor')) {
      return { rule: 'company_name', nullPercent: 0 };
    }
    return { rule: 'person_fullName', nullPercent: 0 };
  }
  if (lower.includes('sku') || lower.includes('reference') || lower.includes('ref_code')) {
    return { rule: 'commerce_sku', nullPercent: 0 };
  }
  if (lower.includes('slug')) return { rule: 'lorem_slug', nullPercent: 0 };
  if (lower.includes('title')) {
    return tLower.includes('product') || tLower.includes('item')
      ? { rule: 'commerce_productName', nullPercent: 0 }
      : { rule: 'lorem_sentence', nullPercent: 0 };
  }
  if (lower.includes('memo') || lower.includes('desc') || lower.includes('note') || lower.includes('comment') || col.type === 'TEXT') {
    return { rule: 'lorem_sentence', nullPercent: 0 };
  }
  if (lower === 'role' || lower === 'action' || lower === 'provider' || lower.includes('entity_type')) {
    return { rule: 'lorem_word', nullPercent: 0 };
  }

  return { rule: 'lorem_word', nullPercent: 0 };
}

export function buildDefaultColumnConfigs(
  schema: CanonicalSchema,
  table: SchemaTable
): Record<string, ColumnSeedConfig> {
  const configs: Record<string, ColumnSeedConfig> = {};
  for (const col of table.columns) {
    configs[col.name] = inferColumnSeedConfig(schema, table, col);
  }
  return configs;
}

export function inspectSeedConstraints(
  schema: CanonicalSchema,
  table: SchemaTable,
  sampleRows: Record<string, RowRecord[]>
): SeedConstraintInfo[] {
  const infos: SeedConstraintInfo[] = [];
  const fks = schema.foreignKeys.filter((f) => f.sourceTableId === table.id);

  for (const col of table.columns) {
    if (col.autoIncrement) {
      infos.push({ columnName: col.name, kind: 'auto', detail: 'Sequential ID' });
    } else if (col.primaryKey) {
      infos.push({ columnName: col.name, kind: 'pk', detail: 'Unique primary key' });
    } else if (col.unique) {
      infos.push({ columnName: col.name, kind: 'unique', detail: 'Unique values' });
    }

    const fk = fks.find((f) => f.sourceColumn === col.name);
    if (fk) {
      const targetTable = schema.tables.find((t) => t.id === fk.targetTableId);
      const parentCount = targetTable ? (sampleRows[targetTable.name] || []).length : 0;
      infos.push({
        columnName: col.name,
        kind: 'fk',
        detail: `${targetTable?.name || '?'}.${fk.targetColumn} (${parentCount} parent row${parentCount === 1 ? '' : 's'})`,
        missingParents: parentCount === 0,
        parentTableName: targetTable?.name,
      });
    }

    if (col.enumName) {
      const enumDef = schema.enums.find((e) => e.name === col.enumName);
      if (enumDef && enumDef.values.length > 0) {
        infos.push({
          columnName: col.name,
          kind: 'enum',
          detail: enumDef.values.join(', '),
        });
      }
    }

    const exprs = getColumnCheckExpressions(table, col);
    if (exprs.length > 0) {
      infos.push({
        columnName: col.name,
        kind: 'check',
        detail: exprs[0],
      });
    }
  }

  return infos;
}

function formatSqlDate(date: Date, withTime: boolean): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const datePart = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  if (!withTime) return datePart;
  return `${datePart} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function isAscii(s: string): boolean {
  return /^[\x20-\x7E]+$/.test(s);
}

function clampStringLength(value: string, col: SchemaColumn, exactLength?: number): string {
  if (exactLength && value.length > exactLength) {
    return value.slice(0, exactLength);
  }
  if (col.length && /^\d+$/.test(col.length)) {
    const maxLen = Number(col.length);
    if (maxLen > 0 && value.length > maxLen) {
      return value.slice(0, maxLen);
    }
  }
  return value;
}

function coerceConstant(raw: string | undefined, col: SchemaColumn): string | number | boolean | null {
  const s = raw ?? '';
  if (s.toUpperCase() === 'NULL' || s === '') return col.notNull ? (col.type === 'INT' || col.type === 'BIGINT' || col.type === 'DECIMAL' ? 0 : '') : null;
  if (col.type === 'BOOLEAN') return s.toLowerCase() === 'true' || s === '1';
  if (col.type === 'INT' || col.type === 'BIGINT' || col.type === 'DECIMAL') {
    const n = Number(s);
    return Number.isNaN(n) ? 0 : n;
  }
  return s;
}

export function generateSeedRows(
  schema: CanonicalSchema,
  table: SchemaTable,
  sampleRows: Record<string, RowRecord[]>,
  count: number,
  options?: {
    mode?: 'append' | 'replace';
    rng?: () => number;
    seed?: number;
    locale?: FakerLocaleId;
    columnConfigs?: Record<string, ColumnSeedConfig>;
    fkStrategy?: 'random' | 'round_robin';
  }
): SeedGenerationResult {
  const safeCount = Math.max(1, Math.min(500, Math.floor(count)));
  const mode = options?.mode ?? 'append';
  const locale = options?.locale ?? 'en';
  const existingRows = mode === 'replace' ? [] : sampleRows[table.name] || [];

  const seedUsed =
    options?.seed !== undefined && Number.isFinite(options.seed)
      ? Math.abs(Math.floor(options.seed))
      : options?.rng
      ? Math.abs(Math.floor(options.rng() * 2147483647))
      : Math.floor(Math.random() * 2147483647);

  const faker = LOCALE_INSTANCES[locale] ?? fakerEN;
  faker.seed(seedUsed);

  const constraints = inspectSeedConstraints(schema, table, sampleRows);
  const warnings: string[] = [];
  const missingParentTables: string[] = [];

  const fkByCol = new Map<string, ForeignKey>();
  for (const fk of schema.foreignKeys) {
    if (fk.sourceTableId === table.id) {
      fkByCol.set(fk.sourceColumn, fk);
    }
  }

  const fkPools = new Map<string, (string | number | boolean | null)[]>();
  for (const [colName, fk] of fkByCol.entries()) {
    const tgtTable = schema.tables.find((t) => t.id === fk.targetTableId);
    const vals = tgtTable
      ? (sampleRows[tgtTable.name] || [])
          .map((r) => r[fk.targetColumn])
          .filter((v) => v !== null && v !== undefined && v !== '')
      : [];
    fkPools.set(colName, vals);
    if (vals.length === 0) {
      if (tgtTable && !missingParentTables.includes(tgtTable.name)) {
        missingParentTables.push(tgtTable.name);
      }
      warnings.push(
        `Parent table "${tgtTable?.name || 'unknown'}" has no rows for foreign key ${colName}; nullable fields will use NULL.`
      );
    }
  }

  // Track used values for PK / unique columns
  const usedValues = new Map<string, Set<string>>();
  for (const col of table.columns) {
    if (col.primaryKey || col.unique) {
      const set = new Set<string>();
      for (const r of existingRows) {
        if (r[col.name] !== undefined && r[col.name] !== null) {
          set.add(String(r[col.name]));
        }
      }
      usedValues.set(col.name, set);
    }
  }

  // Sequential counters for auto-increment / integer PKs
  const nextIntCounter = new Map<string, number>();
  for (const col of table.columns) {
    const cfg = options?.columnConfigs?.[col.name] ?? inferColumnSeedConfig(schema, table, col);
    if (cfg.rule === 'auto_increment' || col.autoIncrement) {
      const maxExisting = existingRows.reduce(
        (m, r) => Math.max(m, Number(r[col.name]) || 0),
        0
      );
      nextIntCounter.set(col.name, maxExisting + 1);
    }
  }

  const rows: RowRecord[] = [];
  for (let i = 0; i < safeCount; i++) {
    const rowFirstName = faker.person.firstName();
    const rowLastName = faker.person.lastName();
    const row: RowRecord = {};
    const emailFirst = isAscii(rowFirstName) ? rowFirstName : fakerEN.person.firstName();
    const emailLast = isAscii(rowLastName) ? rowLastName : fakerEN.person.lastName();

    for (const col of table.columns) {
      const cfg =
        options?.columnConfigs?.[col.name] ?? inferColumnSeedConfig(schema, table, col);

      row[col.name] = generateCellValue({
        col,
        cfg,
        rowIndex: i,
        rowIdx: existingRows.length + i + 1,
        firstName: rowFirstName,
        lastName: rowLastName,
        emailFirst,
        emailLast,
        schema,
        table,
        fkPools,
        fkStrategyDefault: options?.fkStrategy ?? 'random',
        usedValues,
        nextIntCounter,
        faker,
      });
    }
    rows.push(row);
  }

  return { rows, constraints, warnings, missingParentTables, seedUsed };
}

function generateCellValue(ctx: {
  col: SchemaColumn;
  cfg: ColumnSeedConfig;
  rowIndex: number;
  rowIdx: number;
  firstName: string;
  lastName: string;
  emailFirst: string;
  emailLast: string;
  schema: CanonicalSchema;
  table: SchemaTable;
  fkPools: Map<string, (string | number | boolean | null)[]>;
  fkStrategyDefault: 'random' | 'round_robin';
  usedValues: Map<string, Set<string>>;
  nextIntCounter: Map<string, number>;
  faker: Faker;
}): string | number | boolean | null {
  const {
    col,
    cfg,
    rowIndex,
    rowIdx,
    firstName,
    lastName,
    emailFirst,
    emailLast,
    schema,
    table,
    fkPools,
    fkStrategyDefault,
    usedValues,
    nextIntCounter,
    faker,
  } = ctx;

  const lower = col.name.toLowerCase();
  const bounds = parseColumnBounds(col.name, getColumnCheckExpressions(table, col));

  // Optional nullable chance (never on PK or NOT NULL columns)
  if (!col.primaryKey && !col.notNull && cfg.nullPercent > 0) {
    if (faker.number.int({ min: 1, max: 100 }) <= cfg.nullPercent) {
      return null;
    }
  }

  // Constant override
  if (cfg.rule === 'constant') {
    return coerceConstant(cfg.constantValue, col);
  }

  // Sequential PK / auto-increment
  if (nextIntCounter.has(col.name)) {
    const val = nextIntCounter.get(col.name)!;
    nextIntCounter.set(col.name, val + 1);
    usedValues.get(col.name)?.add(String(val));
    return val;
  }

  // Foreign key integrity (random or round-robin)
  if (cfg.rule === 'fk_reference' && fkPools.has(col.name)) {
    const pool = fkPools.get(col.name)!;
    if (pool.length > 0) {
      const strat = cfg.fkStrategy ?? fkStrategyDefault;
      if (strat === 'round_robin') {
        return pool[rowIndex % pool.length];
      }
      return faker.helpers.arrayElement(pool);
    }
    if (!col.notNull) return null;
  }

  // Schema enum
  if (cfg.rule === 'enum_value' && col.enumName) {
    const enumDef = schema.enums.find((e) => e.name === col.enumName);
    if (enumDef && enumDef.values.length > 0) {
      return faker.helpers.arrayElement(enumDef.values);
    }
  }

  const ensureUnique = (base: string, fallback: () => string): string => {
    const trimmed = clampStringLength(base, col, bounds.exactLength);
    const used = usedValues.get(col.name);
    if (!used) return trimmed;
    let candidate = trimmed;
    let tries = 0;
    while (used.has(candidate) && tries < 25) {
      candidate = clampStringLength(fallback(), col, bounds.exactLength);
      tries++;
    }
    used.add(candidate);
    return candidate;
  };

  const withTime = col.type === 'DATETIME' || col.type === 'TIMESTAMP';

  switch (cfg.rule) {
    case 'string_uuid':
      return ensureUnique(faker.string.uuid(), () => faker.string.uuid());

    case 'person_fullName':
      return ensureUnique(
        `${firstName} ${lastName}`,
        () => `${faker.person.fullName()} ${rowIdx}`
      );

    case 'person_firstName':
      return ensureUnique(firstName, () => faker.person.firstName());

    case 'person_lastName':
      return ensureUnique(lastName, () => faker.person.lastName());

    case 'person_jobTitle':
      return clampStringLength(faker.person.jobTitle(), col);

    case 'internet_email': {
      const base = faker.internet.email({
        firstName: emailFirst,
        lastName: emailLast,
      }).toLowerCase();
      return ensureUnique(base, () =>
        faker.internet.email({
          firstName: `${emailFirst}${faker.number.int({ min: 10, max: 999 })}`,
          lastName: emailLast,
        }).toLowerCase()
      );
    }

    case 'internet_username': {
      const base = faker.internet.username({
        firstName: emailFirst,
        lastName: emailLast,
      }).toLowerCase();
      return ensureUnique(base, () => `${base}_${faker.number.int({ min: 10, max: 9999 })}`);
    }

    case 'internet_url':
      return clampStringLength(faker.internet.url(), col);

    case 'internet_ipv4':
      return faker.internet.ipv4();

    case 'phone_number':
      return clampStringLength(faker.phone.number({ style: 'international' }), col);

    case 'company_name':
      return ensureUnique(faker.company.name(), () => `${faker.company.name()} ${rowIdx}`);

    case 'commerce_productName':
      return ensureUnique(faker.commerce.productName(), () => `${faker.commerce.productName()} #${rowIdx}`);

    case 'commerce_department':
      return ensureUnique(faker.commerce.department(), () => `${faker.commerce.department()} ${rowIdx}`);

    case 'commerce_price':
    case 'finance_amount': {
      const rawMin = cfg.min ?? bounds.min ?? 10;
      const effectiveMin = bounds.min !== undefined ? Math.max(rawMin, bounds.min) : rawMin;
      const rawMax = cfg.max ?? bounds.max ?? 4500;
      const effectiveMax = bounds.max !== undefined ? Math.min(rawMax, bounds.max) : rawMax;
      const lo = Math.min(effectiveMin, effectiveMax);
      const hi = Math.max(lo + 0.01, effectiveMax);
      return Number(faker.finance.amount({ min: lo, max: hi, dec: 2 }));
    }

    case 'commerce_sku': {
      const prefix = lower.includes('sku') ? 'SKU' : 'TXN-2026';
      const make = () =>
        `${prefix}-${faker.string.alphanumeric({ length: 6, casing: 'upper' })}`;
      return ensureUnique(make(), make);
    }

    case 'finance_accountNumber': {
      const make = () =>
        `${faker.helpers.arrayElement(['CHK', 'SAV', 'EUR', 'CAD'])}-${faker.finance.accountNumber(8)}`;
      return ensureUnique(make(), make);
    }

    case 'finance_currencyCode':
      return faker.helpers.arrayElement(CURRENCIES);

    case 'location_streetAddress':
      return clampStringLength(faker.location.streetAddress(), col);

    case 'location_city':
      return clampStringLength(faker.location.city(), col);

    case 'location_country':
      return clampStringLength(faker.location.country(), col);

    case 'location_countryCode':
      return faker.location.countryCode('alpha-2');

    case 'location_zipCode':
      return clampStringLength(faker.location.zipCode(), col);

    case 'date_recent': {
      const days = Math.max(1, Math.min(3650, cfg.dateDays ?? 180));
      return formatSqlDate(faker.date.recent({ days, refDate: DEFAULT_REF_DATE }), withTime);
    }

    case 'date_past':
      return formatSqlDate(faker.date.past({ years: 2, refDate: DEFAULT_REF_DATE }), withTime);

    case 'date_future':
      return formatSqlDate(faker.date.future({ years: 1, refDate: DEFAULT_REF_DATE }), withTime);

    case 'date_birthdate':
      return formatSqlDate(
        faker.date.birthdate({ min: 18, max: 70, mode: 'age', refDate: DEFAULT_REF_DATE }),
        withTime
      );

    case 'date_between': {
      const from = cfg.dateFrom ? new Date(cfg.dateFrom) : new Date('2025-01-01');
      const to = cfg.dateTo ? new Date(cfg.dateTo) : DEFAULT_REF_DATE;
      const safeFrom = Number.isNaN(from.getTime()) ? new Date('2025-01-01') : from;
      const safeTo = Number.isNaN(to.getTime()) ? DEFAULT_REF_DATE : to;
      const start = safeFrom <= safeTo ? safeFrom : safeTo;
      const end = safeFrom <= safeTo ? safeTo : safeFrom;
      return formatSqlDate(faker.date.between({ from: start, to: end }), withTime);
    }

    case 'number_int': {
      const rawMin = cfg.min ?? bounds.min ?? 0;
      const effectiveMin = bounds.min !== undefined ? Math.ceil(Math.max(rawMin, bounds.min)) : Math.ceil(rawMin);
      const rawMax = cfg.max ?? bounds.max ?? 10000;
      const effectiveMax = bounds.max !== undefined ? Math.floor(Math.min(rawMax, bounds.max)) : Math.floor(rawMax);
      const lo = Math.min(effectiveMin, effectiveMax);
      const hi = Math.max(lo, effectiveMax);
      const val = faker.number.int({ min: lo, max: hi });
      usedValues.get(col.name)?.add(String(val));
      return val;
    }

    case 'number_float': {
      const rawMin = cfg.min ?? bounds.min ?? 0;
      const effectiveMin = bounds.min !== undefined ? Math.max(rawMin, bounds.min) : rawMin;
      const rawMax = cfg.max ?? bounds.max ?? 1000;
      const effectiveMax = bounds.max !== undefined ? Math.min(rawMax, bounds.max) : rawMax;
      const lo = Math.min(effectiveMin, effectiveMax);
      const hi = Math.max(lo + 0.01, effectiveMax);
      return faker.number.float({ min: lo, max: hi, fractionDigits: 2 });
    }

    case 'datatype_boolean':
      return faker.datatype.boolean({ probability: 0.65 });

    case 'lorem_sentence':
      return clampStringLength(faker.lorem.sentence({ min: 4, max: 9 }), col);

    case 'lorem_slug':
      return ensureUnique(
        `${faker.lorem.slug(2)}-${rowIdx}`,
        () => `${faker.lorem.slug(2)}-${faker.number.int({ min: 100, max: 9999 })}`
      );

    case 'json_object':
      return JSON.stringify({
        source: 'faker',
        seq: rowIdx,
        tag: faker.helpers.arrayElement(['ops', 'billing', 'audit', 'api']),
        ip: faker.internet.ipv4(),
      });

    case 'lorem_word':
    default: {
      if (lower === 'role') return faker.helpers.arrayElement(ROLES);
      if (lower === 'action') return faker.helpers.arrayElement(ACTIONS);
      if (lower === 'provider') return faker.helpers.arrayElement(PROVIDERS);
      if (lower.includes('entity_type')) {
        return faker.helpers.arrayElement(['accounts', 'customers', 'transactions', 'users']);
      }
      if (lower.includes('entity_id')) {
        return String(faker.number.int({ min: 100, max: 9999 }));
      }
      if (col.type === 'BLOB') {
        return `0x${faker.string.hexadecimal({ length: 12, prefix: '' })}`;
      }
      if (bounds.exactLength) {
        return faker.string.alpha({ length: bounds.exactLength, casing: 'upper' });
      }
      const make = () =>
        ensureUnique(
          faker.lorem.word(),
          () => `${faker.lorem.word()}_${faker.number.int({ min: 1, max: 9999 })}`
        );
      return make();
    }
  }
}

export function buildInsertSql(
  dialect: SqlDialect,
  table: SchemaTable,
  rows: RowRecord[]
): string {
  if (rows.length === 0) return '-- No rows generated';
  const q = (n: string) => quoteIdent(n, dialect);
  const cols = table.columns.map((c) => c.name);
  const colList = cols.map(q).join(', ');
  const esc = (v: unknown): string => {
    if (v === null || v === undefined) return 'NULL';
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    return `'${String(v).replace(/'/g, "''")}'`;
  };
  return rows
    .map((r) => `INSERT INTO ${q(table.name)} (${colList}) VALUES (${cols.map((c) => esc(r[c])).join(', ')});`)
    .join('\n');
}
