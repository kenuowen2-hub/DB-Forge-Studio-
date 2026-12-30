import type { CanonicalSchema } from '../types/schema';

export const SQL_KEYWORDS = [
  'SELECT',
  'FROM',
  'WHERE',
  'INNER JOIN',
  'LEFT JOIN',
  'RIGHT JOIN',
  'ON',
  'AND',
  'OR',
  'ORDER BY',
  'GROUP BY',
  'HAVING',
  'LIMIT',
  'OFFSET',
  'INSERT INTO',
  'VALUES',
  'UPDATE',
  'SET',
  'DELETE FROM',
  'CREATE TABLE',
  'CREATE INDEX',
  'ALTER TABLE',
  'DROP TABLE',
  'AS',
  'ASC',
  'DESC',
  'DISTINCT',
  'COUNT',
  'SUM',
  'AVG',
  'MIN',
  'MAX',
  'NULL',
  'IS NULL',
  'IS NOT NULL',
  'LIKE',
  'IN',
  'BETWEEN',
];

export function formatSql(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Normalize whitespace outside single quotes
  const tokens: string[] = [];
  let inStr = false;
  let buf = '';
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "'" && trimmed[i - 1] !== '\\') {
      inStr = !inStr;
      buf += ch;
    } else if (inStr) {
      buf += ch;
    } else if (/\s/.test(ch)) {
      if (buf) {
        tokens.push(buf);
        buf = '';
      }
    } else {
      buf += ch;
    }
  }
  if (buf) tokens.push(buf);

  const kwSet = new Set([
    'SELECT',
    'FROM',
    'WHERE',
    'AND',
    'OR',
    'JOIN',
    'INNER',
    'LEFT',
    'RIGHT',
    'OUTER',
    'ON',
    'GROUP',
    'ORDER',
    'BY',
    'HAVING',
    'LIMIT',
    'OFFSET',
    'INSERT',
    'INTO',
    'VALUES',
    'UPDATE',
    'SET',
    'DELETE',
    'AS',
    'ASC',
    'DESC',
    'DISTINCT',
    'CREATE',
    'TABLE',
    'INDEX',
    'ALTER',
    'DROP',
    'NULL',
    'IS',
    'NOT',
    'LIKE',
    'IN',
  ]);

  let out = tokens
    .map((t) => (kwSet.has(t.toUpperCase()) ? t.toUpperCase() : t))
    .join(' ');

  const clauses = [
    'FROM',
    'LEFT JOIN',
    'RIGHT JOIN',
    'INNER JOIN',
    'JOIN',
    'WHERE',
    'GROUP BY',
    'ORDER BY',
    'HAVING',
    'LIMIT',
    'SET',
    'VALUES',
  ];

  for (const c of clauses) {
    const re = new RegExp(`\\s+(${c})\\b`, 'g');
    out = out.replace(re, '\n$1');
  }
  out = out.replace(/\s+(AND|OR)\b/g, '\n  $1');
  out = out.replace(/;\s*/g, ';\n\n').trim();
  return out;
}

export interface AutocompleteItem {
  label: string;
  kind: 'table' | 'column' | 'keyword';
  detail?: string;
}

export function getAutocompleteSuggestions(
  prefix: string,
  schema: CanonicalSchema
): AutocompleteItem[] {
  const q = prefix.toLowerCase();
  if (!q) return [];

  const items: AutocompleteItem[] = [];
  const seen = new Set<string>();

  for (const t of schema.tables) {
    if (t.name.toLowerCase().includes(q) && !seen.has(`t:${t.name}`)) {
      seen.add(`t:${t.name}`);
      items.push({
        label: t.name,
        kind: 'table',
        detail: `${t.columns.length} cols`,
      });
    }
    for (const c of t.columns) {
      if (c.name.toLowerCase().includes(q) && !seen.has(`c:${c.name}`)) {
        seen.add(`c:${c.name}`);
        items.push({
          label: c.name,
          kind: 'column',
          detail: `${t.name} · ${c.type}`,
        });
      }
    }
  }

  for (const kw of SQL_KEYWORDS) {
    if (kw.toLowerCase().startsWith(q) && !seen.has(`k:${kw}`)) {
      seen.add(`k:${kw}`);
      items.push({ label: kw, kind: 'keyword', detail: 'SQL' });
    }
  }

  return items.slice(0, 12);
}

export function getSnippets(schema: CanonicalSchema): { title: string; sql: string }[] {
  const t1 = schema.tables[0]?.name || 'users';
  const t2 = schema.tables[1]?.name || 'customers';
  const fk = schema.foreignKeys[0];
  const srcTbl = fk ? schema.tables.find((t) => t.id === fk.sourceTableId)?.name : t2;
  const tgtTbl = fk ? schema.tables.find((t) => t.id === fk.targetTableId)?.name : t1;

  return [
    {
      title: `SELECT from ${t1}`,
      sql: `SELECT *\nFROM ${t1}\nLIMIT 25;`,
    },
    {
      title: 'INNER JOIN tables',
      sql: fk
        ? `SELECT a.*, b.*\nFROM ${srcTbl} a\nINNER JOIN ${tgtTbl} b ON a.${fk.sourceColumn} = b.${fk.targetColumn}\nLIMIT 20;`
        : `SELECT a.*, b.*\nFROM ${t1} a\nINNER JOIN ${t2} b ON a.id = b.id\nLIMIT 20;`,
    },
    {
      title: 'COUNT summary',
      sql: `SELECT COUNT(*) AS total_rows\nFROM ${t1};`,
    },
    {
      title: 'INSERT template',
      sql: (() => {
        const tbl = schema.tables[0];
        if (!tbl) return `INSERT INTO ${t1} (name) VALUES ('sample');`;
        const cols = tbl.columns.filter((c) => !c.autoIncrement).slice(0, 3);
        const vals = cols.map((c) =>
          c.type === 'BOOLEAN' ? 'true' : c.type === 'INT' || c.type === 'BIGINT' || c.type === 'DECIMAL' ? '100' : `'sample_${c.name}'`
        );
        return `INSERT INTO ${tbl.name} (${cols.map((c) => c.name).join(', ')})\nVALUES (${vals.join(', ')});`;
      })(),
    },
    {
      title: 'CREATE INDEX template',
      sql: `CREATE INDEX idx_${t1}_sample ON ${t1} (${schema.tables[0]?.columns[1]?.name || 'id'});`,
    },
  ];
}
