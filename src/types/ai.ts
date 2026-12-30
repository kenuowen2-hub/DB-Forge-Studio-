import type {
  AbstractDataType,
  CanonicalSchema,
  Cardinality,
  ReferentialAction,
  RowRecord,
  SqlDialect,
} from './schema';

export type AiModelId = 'gemini-helium' | 'gemini-3.5-flash-lite';

export const DEFAULT_AI_MODEL: AiModelId = 'gemini-3.5-flash-lite';

export type AiThinkingLevel = 'low' | 'medium' | 'high';

export type AiWorkspaceMode = 'generate' | 'analyze' | 'advise' | 'assist' | 'crash-test' | 'perf-audit';

export type AiAssistTask = 'nl-to-sql' | 'fix-sql' | 'build-view' | 'generate-code';

export type AiCodeTarget = 'typescript-node' | 'python-flask' | 'sqlalchemy' | 'prisma';

export interface AiModelOption {
  id: AiModelId;
  label: string;
  description: string;
}

export const AI_MODEL_OPTIONS: AiModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'gemini-3.5-flash-lite',
    description: 'Fast default (~1-2s structured output)',
  },
  {
    id: 'gemini-helium',
    label: 'gemini-helium',
    description: 'Deeper schema reasoning (slower)',
  },
];

export const AI_THINKING_OPTIONS: { id: AiThinkingLevel; label: string }[] = [
  { id: 'low', label: 'Fast' },
  { id: 'medium', label: 'Balanced' },
  { id: 'high', label: 'Deep' },
];

export interface AiTokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  durationMs: number;
  model: AiModelId;
}

export interface AiStatusResponse {
  configured: boolean;
  defaultModel: AiModelId;
  models: AiModelId[];
}

export interface AiColumnSpec {
  name: string;
  type: AbstractDataType | string;
  length?: string;
  primaryKey?: boolean;
  autoIncrement?: boolean;
  notNull?: boolean;
  unique?: boolean;
  defaultValue?: string;
  checkConstraint?: string;
  comment?: string;
}

export interface AiIndexSpec {
  name: string;
  columns: string[];
  unique?: boolean;
  type?: 'BTREE' | 'HASH' | 'GIN';
}

export interface AiTableSpec {
  name: string;
  comment?: string;
  columns: AiColumnSpec[];
  indexes?: AiIndexSpec[];
}

export interface AiForeignKeySpec {
  name?: string;
  sourceTable: string;
  sourceColumn: string;
  targetTable: string;
  targetColumn: string;
  cardinality?: Cardinality;
  onDelete?: ReferentialAction;
  onUpdate?: ReferentialAction;
}

export interface AiViewSpec {
  name: string;
  query: string;
  comment?: string;
}

export interface AiQuerySpec {
  title: string;
  sql: string;
  description?: string;
}

export interface AiSeedTableRows {
  tableName: string;
  rows: Array<{ values: Array<{ column: string; value: string }> }>;
}

export interface AiGeneratedSchemaPayload {
  projectTitle: string;
  summary: string;
  tables: AiTableSpec[];
  foreignKeys: AiForeignKeySpec[];
  views: AiViewSpec[];
  starterQueries: AiQuerySpec[];
  sampleRows: AiSeedTableRows[];
}

export const PATCH_OP_KINDS = [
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
] as const;

export type AiPatchKind = (typeof PATCH_OP_KINDS)[number];

export interface AiPatchOperation {
  op: AiPatchKind;
  description: string;
  tableName?: string;
  columnName?: string;
  table?: AiTableSpec;
  column?: AiColumnSpec;
  foreignKey?: AiForeignKeySpec;
  index?: AiIndexSpec;
  view?: AiViewSpec;
  query?: AiQuerySpec;
  rowsToUpsert?: Array<{
    rowIndex: number;
    values: Array<{ column: string; value: string }>;
  }>;
  rowIndicesToDelete?: number[];
  destructive?: boolean;
}

export interface AiDiagnosticIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  category:
    | 'missing-pk'
    | 'broken-fk'
    | 'circular-fk'
    | 'weak-type'
    | 'missing-index'
    | 'data-integrity'
    | 'naming'
    | 'other';
  targetTable?: string;
  targetColumn?: string;
  title: string;
  explanation: string;
  patches: AiPatchOperation[];
}

export interface AiAnalyzePayload {
  summary: string;
  healthScore: number;
  issues: AiDiagnosticIssue[];
}

export interface AiAdvisorSuggestion {
  id: string;
  priority: 'high' | 'medium' | 'low';
  category:
    | 'audit-fields'
    | 'soft-delete'
    | 'constraint'
    | 'index'
    | 'missing-table'
    | 'reconciliation-view'
    | 'security'
    | 'other';
  title: string;
  rationale: string;
  impact: string;
  patches: AiPatchOperation[];
}

export interface AiAdvisePayload {
  summary: string;
  completenessScore: number;
  suggestions: AiAdvisorSuggestion[];
}

export interface AiAssistPayload {
  title: string;
  summary: string;
  language: 'sql' | 'typescript' | 'python' | 'prisma' | 'text';
  code: string;
  viewName?: string;
  queryTitle?: string;
  notes: string[];
  patches?: AiPatchOperation[];
}

export interface AiApiResult<T> {
  data: T;
  usage: AiTokenUsage;
}

export interface AiChangeHistoryEntry {
  id: string;
  timestamp: string;
  mode: AiWorkspaceMode;
  summary: string;
  model: AiModelId;
  appliedCount: number;
  schemaBefore: CanonicalSchema;
  sampleRowsBefore: Record<string, RowRecord[]>;
  reverted?: boolean;
}

export interface AiGenerateRequest {
  prompt: string;
  dialect: SqlDialect;
  constraints?: string;
  model: AiModelId;
  thinkingLevel: AiThinkingLevel;
}

export interface AiSchemaActionRequest {
  schema: CanonicalSchema;
  sampleRows: Record<string, RowRecord[]>;
  dialect: SqlDialect;
  focusPrompt?: string;
  model: AiModelId;
  thinkingLevel: AiThinkingLevel;
}

export interface AiCopilotMessage {
  id: string;
  role: 'user' | 'assistant';
  timestamp: string;
  title?: string;
  text: string;
  code?: string;
  language?: 'sql' | 'code';
  patches?: AiPatchOperation[];
  mode?: AiWorkspaceMode;
  usage?: AiTokenUsage;
}

export interface AiConversationTurn {
  role: 'user' | 'assistant';
  text: string;
  code?: string;
}

export interface AiAssistRequest {
  task: AiAssistTask;
  prompt: string;
  currentSql?: string;
  sqlError?: string;
  codeTarget?: AiCodeTarget;
  conversation?: AiConversationTurn[];
  schema: CanonicalSchema;
  dialect: SqlDialect;
  model: AiModelId;
  thinkingLevel: AiThinkingLevel;
}

export interface AiCrashAuditFinding {
  id: string;
  severity: 'crash' | 'warning' | 'info';
  area: 'ddl' | 'table' | 'foreign-key' | 'view' | 'query' | 'constraint' | 'performance';
  target: string;
  title: string;
  rootCause: string;
  recommendation: string;
  patches: AiPatchOperation[];
}

export interface AiCrashAuditPayload {
  summary: string;
  verdict: 'SAFE' | 'RISK' | 'WILL_CRASH';
  crashScore: number;
  findings: AiCrashAuditFinding[];
}

export interface AiCrashAuditRequest {
  schema: CanonicalSchema;
  dialect: SqlDialect;
  views: Array<{ name: string; query: string }>;
  queries: Array<{ title: string; sql: string }>;
  localReportSummary: string;
  failedChecks: Array<{ category: string; target: string; message: string; detail?: string }>;
  model: AiModelId;
  thinkingLevel: AiThinkingLevel;
}
