import type {
  CanonicalSchema,
  SchemaColumn,
  SchemaEnum,
  SchemaTable,
  SchemaView,
} from '../types/schema';

export interface TableSearchMatch {
  table: SchemaTable;
  tableNameMatched: boolean;
  commentMatched: boolean;
  matchedColumns: SchemaColumn[];
}

export interface SchemaSearchResult {
  query: string;
  isActive: boolean;
  tableMatches: TableSearchMatch[];
  viewMatches: SchemaView[];
  enumMatches: SchemaEnum[];
  totalTableMatches: number;
  totalColumnMatches: number;
}

export function searchSchemaObjects(
  schema: CanonicalSchema,
  rawQuery: string
): SchemaSearchResult {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    return {
      query: '',
      isActive: false,
      tableMatches: schema.tables.map((table) => ({
        table,
        tableNameMatched: true,
        commentMatched: false,
        matchedColumns: [],
      })),
      viewMatches: schema.views,
      enumMatches: schema.enums,
      totalTableMatches: schema.tables.length,
      totalColumnMatches: 0,
    };
  }

  const tableMatches: TableSearchMatch[] = [];
  let totalColumnMatches = 0;

  for (const table of schema.tables) {
    const tableNameMatched = table.name.toLowerCase().includes(query);
    const commentMatched = (table.comment || '').toLowerCase().includes(query);
    const matchedColumns = table.columns.filter((col) => {
      const typeLabel = col.length ? `${col.type}(${col.length})` : col.type;
      return (
        col.name.toLowerCase().includes(query) ||
        typeLabel.toLowerCase().includes(query) ||
        (col.comment || '').toLowerCase().includes(query)
      );
    });

    if (tableNameMatched || commentMatched || matchedColumns.length > 0) {
      tableMatches.push({
        table,
        tableNameMatched,
        commentMatched,
        matchedColumns,
      });
      totalColumnMatches += matchedColumns.length;
    }
  }

  const viewMatches = schema.views.filter(
    (v) =>
      v.name.toLowerCase().includes(query) ||
      (v.comment || '').toLowerCase().includes(query) ||
      v.query.toLowerCase().includes(query)
  );

  const enumMatches = schema.enums.filter(
    (en) =>
      en.name.toLowerCase().includes(query) ||
      en.values.some((val) => val.toLowerCase().includes(query))
  );

  return {
    query,
    isActive: true,
    tableMatches,
    viewMatches,
    enumMatches,
    totalTableMatches: tableMatches.length,
    totalColumnMatches,
  };
}
