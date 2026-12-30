export const ABSTRACT_TYPE_ENUM = [
  'INT',
  'BIGINT',
  'DECIMAL',
  'VARCHAR',
  'TEXT',
  'BOOLEAN',
  'DATE',
  'DATETIME',
  'TIMESTAMP',
  'UUID',
  'JSON',
  'BLOB',
];

const COLUMN_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'snake_case column name' },
    type: { type: 'string', enum: ABSTRACT_TYPE_ENUM },
    length: { type: 'string', description: 'Length or precision e.g. 120 or 14,2' },
    primaryKey: { type: 'boolean' },
    autoIncrement: { type: 'boolean' },
    notNull: { type: 'boolean' },
    unique: { type: 'boolean' },
    defaultValue: { type: 'string' },
    checkConstraint: { type: 'string' },
    comment: { type: 'string' },
  },
  required: ['name', 'type', 'primaryKey', 'notNull'],
};

const INDEX_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    columns: { type: 'array', items: { type: 'string' } },
    unique: { type: 'boolean' },
  },
  required: ['name', 'columns', 'unique'],
};

const TABLE_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'snake_case table name' },
    comment: { type: 'string' },
    columns: { type: 'array', items: COLUMN_SCHEMA },
    indexes: { type: 'array', items: INDEX_SCHEMA },
  },
  required: ['name', 'columns'],
};

const FK_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    sourceTable: { type: 'string' },
    sourceColumn: { type: 'string' },
    targetTable: { type: 'string' },
    targetColumn: { type: 'string' },
    cardinality: { type: 'string', enum: ['1:1', '1:N', 'N:M'] },
    onDelete: { type: 'string', enum: ['CASCADE', 'SET NULL', 'RESTRICT', 'NO ACTION'] },
    onUpdate: { type: 'string', enum: ['CASCADE', 'SET NULL', 'RESTRICT', 'NO ACTION'] },
  },
  required: ['sourceTable', 'sourceColumn', 'targetTable', 'targetColumn'],
};

const VIEW_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    query: { type: 'string', description: 'SELECT query body without CREATE VIEW prefix' },
    comment: { type: 'string' },
  },
  required: ['name', 'query'],
};

const QUERY_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    sql: { type: 'string' },
    description: { type: 'string' },
  },
  required: ['title', 'sql'],
};

const KEY_VALUE_SCHEMA = {
  type: 'object',
  properties: {
    column: { type: 'string' },
    value: { type: 'string', description: 'String representation of scalar value or NULL' },
  },
  required: ['column', 'value'],
};

const SEED_TABLE_SCHEMA = {
  type: 'object',
  properties: {
    tableName: { type: 'string' },
    rows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          values: { type: 'array', items: KEY_VALUE_SCHEMA },
        },
        required: ['values'],
      },
    },
  },
  required: ['tableName', 'rows'],
};

export const GENERATE_SCHEMA_JSON_SCHEMA = {
  type: 'object',
  properties: {
    projectTitle: { type: 'string' },
    summary: { type: 'string' },
    tables: { type: 'array', items: TABLE_SCHEMA },
    foreignKeys: { type: 'array', items: FK_SCHEMA },
    views: { type: 'array', items: VIEW_SCHEMA },
    starterQueries: { type: 'array', items: QUERY_SCHEMA },
    sampleRows: { type: 'array', items: SEED_TABLE_SCHEMA },
  },
  required: ['projectTitle', 'summary', 'tables', 'foreignKeys', 'views', 'starterQueries', 'sampleRows'],
};

export const PATCH_OP_SCHEMA = {
  type: 'object',
  properties: {
    op: {
      type: 'string',
      enum: [
        'addTable',
        'addColumn',
        'modifyColumn',
        'addForeignKey',
        'addIndex',
        'addView',
        'addQuery',
        'patchRows',
        'dropTable',
        'dropColumn',
        'deleteRows',
      ],
    },
    description: { type: 'string' },
    tableName: { type: 'string' },
    columnName: { type: 'string' },
    table: TABLE_SCHEMA,
    column: COLUMN_SCHEMA,
    foreignKey: FK_SCHEMA,
    index: INDEX_SCHEMA,
    view: VIEW_SCHEMA,
    query: QUERY_SCHEMA,
    rowsToUpsert: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rowIndex: { type: 'integer', description: '0-based index to update, or -1 to insert' },
          values: { type: 'array', items: KEY_VALUE_SCHEMA },
        },
        required: ['rowIndex', 'values'],
      },
    },
    rowIndicesToDelete: { type: 'array', items: { type: 'integer' } },
    destructive: { type: 'boolean' },
  },
  required: ['op', 'description'],
};

export const ANALYZE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    healthScore: { type: 'integer', description: '0 to 100 schema health score' },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          severity: { type: 'string', enum: ['error', 'warning', 'info'] },
          category: {
            type: 'string',
            enum: [
              'missing-pk',
              'broken-fk',
              'circular-fk',
              'weak-type',
              'missing-index',
              'data-integrity',
              'naming',
              'other',
            ],
          },
          targetTable: { type: 'string' },
          targetColumn: { type: 'string' },
          title: { type: 'string' },
          explanation: { type: 'string' },
          patches: { type: 'array', items: PATCH_OP_SCHEMA },
        },
        required: ['id', 'severity', 'category', 'title', 'explanation', 'patches'],
      },
    },
  },
  required: ['summary', 'healthScore', 'issues'],
};

export const ADVISE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    completenessScore: { type: 'integer', description: '0 to 100 completeness score' },
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          priority: { type: 'string', enum: ['high', 'medium', 'low'] },
          category: {
            type: 'string',
            enum: [
              'audit-fields',
              'soft-delete',
              'constraint',
              'index',
              'missing-table',
              'reconciliation-view',
              'security',
              'other',
            ],
          },
          title: { type: 'string' },
          rationale: { type: 'string' },
          impact: { type: 'string' },
          patches: { type: 'array', items: PATCH_OP_SCHEMA },
        },
        required: ['id', 'priority', 'category', 'title', 'rationale', 'impact', 'patches'],
      },
    },
  },
  required: ['summary', 'completenessScore', 'suggestions'],
};

export const ASSIST_JSON_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    summary: { type: 'string' },
    language: { type: 'string', enum: ['sql', 'typescript', 'python', 'prisma', 'text'] },
    code: { type: 'string' },
    viewName: { type: 'string' },
    queryTitle: { type: 'string' },
    notes: { type: 'array', items: { type: 'string' } },
    patches: { type: 'array', items: PATCH_OP_SCHEMA },
  },
  required: ['title', 'summary', 'language', 'code', 'notes'],
};

export const CRASH_AUDIT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    verdict: { type: 'string', enum: ['SAFE', 'RISK', 'WILL_CRASH'] },
    crashScore: { type: 'integer', description: '0 to 100 crash resilience score' },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          severity: { type: 'string', enum: ['crash', 'warning', 'info'] },
          area: {
            type: 'string',
            enum: ['ddl', 'table', 'foreign-key', 'view', 'query', 'constraint', 'performance'],
          },
          target: { type: 'string' },
          title: { type: 'string' },
          rootCause: { type: 'string' },
          recommendation: { type: 'string' },
          patches: { type: 'array', items: PATCH_OP_SCHEMA },
        },
        required: ['id', 'severity', 'area', 'target', 'title', 'rootCause', 'recommendation', 'patches'],
      },
    },
  },
  required: ['summary', 'verdict', 'crashScore', 'findings'],
};

