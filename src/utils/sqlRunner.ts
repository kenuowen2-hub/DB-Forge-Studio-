import type { CanonicalSchema, QueryResult, RowRecord } from '../types/schema';

function unquote(name: string): string {
  return name.trim().replace(/^[`"\[]/, '').replace(/[`"\]]$/, '').trim();
}

function parseValue(raw: string): string | number | boolean | null {
  const s = raw.trim();
  if (/^NULL$/i.test(s)) return null;
  if (/^TRUE$/i.test(s)) return true;
  if (/^FALSE$/i.test(s)) return false;
  if (/^'(.*)'$/.test(s)) return s.slice(1, -1).replace(/''/g, "'");
  if (/^"(.*)"$/.test(s)) return s.slice(1, -1);
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function splitValuesList(raw: string): string[] {
  const out: string[] = [];
  let inStr = false;
  let buf = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "'" && raw[i - 1] !== '\\') {
      inStr = !inStr;
      buf += ch;
    } else if (ch === ',' && !inStr) {
      out.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out;
}

function evaluateCondition(row: RowRecord, expr: string): boolean {
  const trimmed = expr.trim();
  if (!trimmed) return true;

  // Handle OR (lower precedence)
  if (/\s+OR\s+/i.test(trimmed)) {
    return trimmed.split(/\s+OR\s+/i).some((part) => evaluateCondition(row, part));
  }
  // Handle AND
  if (/\s+AND\s+/i.test(trimmed)) {
    return trimmed.split(/\s+AND\s+/i).every((part) => evaluateCondition(row, part));
  }

  // IS NULL / IS NOT NULL
  const nullM = trimmed.match(/^([`"\[.\w\]]+)\s+IS\s+(NOT\s+)?NULL$/i);
  if (nullM) {
    const key = resolveKey(row, unquote(nullM[1]));
    const val = row[key];
    return nullM[2] ? val !== null && val !== undefined : val === null || val === undefined;
  }

  // LIKE
  const likeM = trimmed.match(/^([`"\[.\w\]]+)\s+LIKE\s+'((?:''|[^'])*)'$/i);
  if (likeM) {
    const key = resolveKey(row, unquote(likeM[1]));
    const val = String(row[key] ?? '');
    const pattern = likeM[2].replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
    return new RegExp(`^${pattern}$`, 'i').test(val);
  }

  // IN (...)
  const inM = trimmed.match(/^([`"\[.\w\]]+)\s+IN\s*\(([^)]+)\)$/i);
  if (inM) {
    const key = resolveKey(row, unquote(inM[1]));
    const list = splitValuesList(inM[2]).map(parseValue);
    return list.some((v) => String(v) === String(row[key]));
  }

  // Comparison ops
  const cmpM = trimmed.match(/^([`"\[.\w\]]+)\s*(=|!=|<>|>=|<=|>|<)\s*(.+)$/);
  if (cmpM) {
    const key = resolveKey(row, unquote(cmpM[1]));
    const left = row[key];
    const op = cmpM[2];
    const right = parseValue(cmpM[3]);
    if (op === '=') return String(left ?? '') === String(right ?? '') || left === right;
    if (op === '!=' || op === '<>') return String(left ?? '') !== String(right ?? '');
    const ln = Number(left);
    const rn = Number(right);
    if (!Number.isNaN(ln) && !Number.isNaN(rn)) {
      if (op === '>') return ln > rn;
      if (op === '<') return ln < rn;
      if (op === '>=') return ln >= rn;
      if (op === '<=') return ln <= rn;
    }
    const ls = String(left ?? '');
    const rs = String(right ?? '');
    if (op === '>') return ls > rs;
    if (op === '<') return ls < rs;
    if (op === '>=') return ls >= rs;
    if (op === '<=') return ls <= rs;
  }

  return true;
}

function resolveKey(row: RowRecord, rawCol: string): string {
  if (rawCol in row) return rawCol;
  const bare = rawCol.includes('.') ? rawCol.split('.').pop()! : rawCol;
  if (bare in row) return bare;
  const lower = bare.toLowerCase();
  const found = Object.keys(row).find((k) => k.toLowerCase() === lower || k.toLowerCase().endsWith(`.${lower}`));
  return found || bare;
}

export interface RunSqlOutcome {
  result: QueryResult;
  nextRows?: Record<string, RowRecord[]>;
}

export function runSimulatedSql(
  rawSql: string,
  schema: CanonicalSchema,
  sampleRows: Record<string, RowRecord[]>
): RunSqlOutcome {
  const start = performance.now();
  const sql = rawSql
    .replace(/--[^\n]*/g, '')
    .trim()
    .replace(/;+\s*$/, '');

  const elapsed = () => Math.max(1, Math.round(performance.now() - start));

  if (!sql) {
    return {
      result: {
        columns: [],
        rows: [],
        rowCount: 0,
        durationMs: elapsed(),
        statementType: 'ERROR',
        message: 'No SQL statement to execute.',
        error: 'Editor is empty. Enter a SELECT, INSERT, UPDATE, or DELETE statement.',
      },
    };
  }

  const findTableRows = (name: string): { tableName: string; rows: RowRecord[] } | null => {
    const t = schema.tables.find((tb) => tb.name.toLowerCase() === unquote(name).toLowerCase());
    if (!t) return null;
    return { tableName: t.name, rows: sampleRows[t.name] || [] };
  };

  // INSERT
  const insM = sql.match(
    /^INSERT\s+INTO\s+([`"\[]?[\w]+[`"\]]?)\s*(?:\(([^)]+)\))?\s*VALUES\s*\(([\s\S]+)\)$/i
  );
  if (insM) {
    const tbl = schema.tables.find((t) => t.name.toLowerCase() === unquote(insM[1]).toLowerCase());
    if (!tbl) {
      return {
        result: {
          columns: [],
          rows: [],
          rowCount: 0,
          durationMs: elapsed(),
          statementType: 'ERROR',
          message: `Table "${unquote(insM[1])}" not found.`,
          error: `Table "${unquote(insM[1])}" does not exist in the current schema.`,
        },
      };
    }
    const cols = insM[2]
      ? insM[2].split(',').map(unquote)
      : tbl.columns.map((c) => c.name);
    const vals = splitValuesList(insM[3]).map(parseValue);
    const existing = sampleRows[tbl.name] || [];
    const newRow: RowRecord = {};
    for (const c of tbl.columns) {
      if (c.autoIncrement) {
        const maxId = existing.reduce((m, r) => Math.max(m, Number(r[c.name]) || 0), 0);
        newRow[c.name] = maxId + 1;
      } else {
        newRow[c.name] = c.defaultValue ? parseValue(c.defaultValue) : null;
      }
    }
    cols.forEach((col, i) => {
      newRow[col] = vals[i] ?? null;
    });
    const nextRows = { ...sampleRows, [tbl.name]: [...existing, newRow] };
    return {
      nextRows,
      result: {
        columns: [],
        rows: [],
        rowCount: 0,
        affectedRows: 1,
        durationMs: elapsed(),
        statementType: 'INSERT',
        message: `1 row inserted into "${tbl.name}" (in-memory preview).`,
      },
    };
  }

  // UPDATE
  const updM = sql.match(
    /^UPDATE\s+([`"\[]?[\w]+[`"\]]?)\s+SET\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+))?$/i
  );
  if (updM) {
    const found = findTableRows(updM[1]);
    if (!found) {
      return {
        result: {
          columns: [],
          rows: [],
          rowCount: 0,
          durationMs: elapsed(),
          statementType: 'ERROR',
          message: `Table "${unquote(updM[1])}" not found.`,
          error: `Table "${unquote(updM[1])}" does not exist.`,
        },
      };
    }
    const assignments = splitValuesList(updM[2]).map((pair) => {
      const eq = pair.indexOf('=');
      return {
        col: unquote(pair.slice(0, eq)),
        val: parseValue(pair.slice(eq + 1)),
      };
    });
    let affected = 0;
    const updated = found.rows.map((r) => {
      if (!updM[3] || evaluateCondition(r, updM[3])) {
        affected++;
        const copy = { ...r };
        for (const a of assignments) copy[a.col] = a.val;
        return copy;
      }
      return r;
    });
    return {
      nextRows: { ...sampleRows, [found.tableName]: updated },
      result: {
        columns: [],
        rows: [],
        rowCount: 0,
        affectedRows: affected,
        durationMs: elapsed(),
        statementType: 'UPDATE',
        message: `${affected} row(s) updated in "${found.tableName}" (in-memory preview).`,
      },
    };
  }

  // DELETE
  const delM = sql.match(
    /^DELETE\s+FROM\s+([`"\[]?[\w]+[`"\]]?)(?:\s+WHERE\s+([\s\S]+))?$/i
  );
  if (delM) {
    const found = findTableRows(delM[1]);
    if (!found) {
      return {
        result: {
          columns: [],
          rows: [],
          rowCount: 0,
          durationMs: elapsed(),
          statementType: 'ERROR',
          message: `Table "${unquote(delM[1])}" not found.`,
          error: `Table "${unquote(delM[1])}" does not exist.`,
        },
      };
    }
    const kept = delM[2] ? found.rows.filter((r) => !evaluateCondition(r, delM[2])) : [];
    const affected = found.rows.length - kept.length;
    return {
      nextRows: { ...sampleRows, [found.tableName]: kept },
      result: {
        columns: [],
        rows: [],
        rowCount: 0,
        affectedRows: affected,
        durationMs: elapsed(),
        statementType: 'DELETE',
        message: `${affected} row(s) deleted from "${found.tableName}" (in-memory preview).`,
      },
    };
  }

  // SELECT
  const selM = sql.match(
    /^SELECT\s+(DISTINCT\s+)?([\s\S]+?)\s+FROM\s+([`"\[]?[\w]+[`"\]]?)(?:\s+(?:AS\s+)?(\w+))?([\s\S]*)$/i
  );
  if (selM) {
    const isDistinct = Boolean(selM[1]);
    const selectList = selM[2].trim();
    const baseFound = findTableRows(selM[3]);
    if (!baseFound) {
      return {
        result: {
          columns: [],
          rows: [],
          rowCount: 0,
          durationMs: elapsed(),
          statementType: 'ERROR',
          message: `Table "${unquote(selM[3])}" not found.`,
          error: `Table "${unquote(selM[3])}" does not exist in schema.`,
        },
      };
    }
    const baseAlias = selM[4] && !/^(INNER|LEFT|RIGHT|JOIN|WHERE|GROUP|ORDER|LIMIT)$/i.test(selM[4])
      ? selM[4]
      : baseFound.tableName;
    let tail = (selM[4] && /^(INNER|LEFT|RIGHT|JOIN|WHERE|GROUP|ORDER|LIMIT)$/i.test(selM[4])
      ? `${selM[4]} ${selM[5]}`
      : selM[5]
    ).trim();

    // Working rows store both unqualified and alias-qualified keys
    let working: RowRecord[] = baseFound.rows.map((r) => {
      const merged: RowRecord = { ...r };
      for (const [k, v] of Object.entries(r)) {
        merged[`${baseAlias}.${k}`] = v;
        merged[`${baseFound.tableName}.${k}`] = v;
      }
      return merged;
    });

    // Optional JOIN(s)
    const joinRe = /^(?:INNER|LEFT|RIGHT)?\s*JOIN\s+([`"\[]?[\w]+[`"\]]?)(?:\s+(?:AS\s+)?(\w+))?\s+ON\s+([`"\[.\w\]]+)\s*=\s*([`"\[.\w\]]+)/i;
    while (joinRe.test(tail)) {
      const jm = tail.match(joinRe)!;
      const isLeft = /^LEFT\s+JOIN/i.test(tail);
      const jFound = findTableRows(jm[1]);
      const jAlias = jm[2] || jm[1];
      if (!jFound) {
        return {
          result: {
            columns: [],
            rows: [],
            rowCount: 0,
            durationMs: elapsed(),
            statementType: 'ERROR',
            message: `Joined table "${unquote(jm[1])}" not found.`,
            error: `Joined table "${unquote(jm[1])}" does not exist.`,
          },
        };
      }
      const nextWorking: RowRecord[] = [];
      for (const lrow of working) {
        let matched = false;
        for (const rrow of jFound.rows) {
          const cand: RowRecord = { ...lrow };
          for (const [k, v] of Object.entries(rrow)) {
            if (!(k in cand)) cand[k] = v;
            cand[`${jAlias}.${k}`] = v;
            cand[`${jFound.tableName}.${k}`] = v;
          }
          const lk = resolveKey(cand, unquote(jm[3]));
          const rk = resolveKey(cand, unquote(jm[4]));
          if (String(cand[lk] ?? '') === String(cand[rk] ?? '') && cand[lk] !== null) {
            matched = true;
            nextWorking.push(cand);
          }
        }
        if (!matched && isLeft) {
          nextWorking.push(lrow);
        }
      }
      working = nextWorking;
      tail = tail.slice(jm[0].length).trim();
    }

    // WHERE
    const whereM = tail.match(/^WHERE\s+([\s\S]+?)(?=\s+(?:GROUP\s+BY|ORDER\s+BY|LIMIT)|$)/i);
    if (whereM) {
      working = working.filter((r) => evaluateCondition(r, whereM[1]));
      tail = tail.slice(whereM[0].length).trim();
    }

    // ORDER BY
    const orderM = tail.match(/ORDER\s+BY\s+([`"\[.\w\]]+)(?:\s+(ASC|DESC))?/i);
    const limitM = tail.match(/LIMIT\s+(\d+)/i);

    const hasAggregate = /\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(selectList);
    const baseCols =
      schema.tables.find((t) => t.name === baseFound.tableName)?.columns.map((c) => c.name) ||
      Object.keys(baseFound.rows[0] || {});

    if (hasAggregate) {
      const exprs = splitValuesList(selectList);
      const aggRow: RowRecord = {};
      const outCols: string[] = [];
      for (const expr of exprs) {
        const asM = expr.match(/^([\s\S]+?)\s+AS\s+([`"\[]?[\w]+[`"\]]?)$/i);
        const body = (asM ? asM[1] : expr).trim();
        const alias = unquote(asM ? asM[2] : body);
        outCols.push(alias);
        const fnM = body.match(/^(COUNT|SUM|AVG|MIN|MAX)\s*\(\s*([^)]+)\s*\)$/i);
        if (fnM) {
          const fn = fnM[1].toUpperCase();
          const arg = fnM[2].trim();
          if (fn === 'COUNT') {
            aggRow[alias] =
              arg === '*'
                ? working.length
                : working.filter((r) => r[resolveKey(r, unquote(arg))] !== null && r[resolveKey(r, unquote(arg))] !== undefined).length;
          } else {
            const nums = working
              .map((r) => Number(r[resolveKey(r, unquote(arg))]))
              .filter((n) => !Number.isNaN(n));
            if (fn === 'SUM') aggRow[alias] = Number(nums.reduce((a, b) => a + b, 0).toFixed(2));
            else if (fn === 'AVG') aggRow[alias] = nums.length ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2)) : 0;
            else if (fn === 'MIN') aggRow[alias] = nums.length ? Math.min(...nums) : null;
            else if (fn === 'MAX') aggRow[alias] = nums.length ? Math.max(...nums) : null;
          }
        } else {
          aggRow[alias] = working[0]?.[resolveKey(working[0], unquote(body))] ?? null;
        }
      }
      return {
        result: {
          columns: outCols,
          rows: [aggRow],
          rowCount: 1,
          durationMs: elapsed(),
          statementType: 'SELECT',
          message: `1 row returned in ${elapsed()}ms.`,
        },
      };
    }

    if (orderM) {
      const sortCol = unquote(orderM[1]);
      const desc = orderM[2]?.toUpperCase() === 'DESC';
      working = [...working].sort((a, b) => {
        const av = a[resolveKey(a, sortCol)];
        const bv = b[resolveKey(b, sortCol)];
        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av ?? '').localeCompare(String(bv ?? ''));
        return desc ? -cmp : cmp;
      });
    }

    // Projection
    const exprs = splitValuesList(selectList);
    const outCols: string[] = [];
    const mappedRows: RowRecord[] = [];

    if (selectList === '*' || selectList.endsWith('.*')) {
      const colSet = new Set<string>(baseCols);
      for (const r of working) {
        for (const k of Object.keys(r)) {
          if (!k.includes('.')) colSet.add(k);
        }
      }
      outCols.push(...Array.from(colSet));
      for (const r of working) {
        const out: RowRecord = {};
        for (const c of outCols) out[c] = r[c] ?? null;
        mappedRows.push(out);
      }
    } else {
      const parsed = exprs.flatMap((expr) => {
        if (expr === '*' || expr.endsWith('.*')) {
          return baseCols.map((c) => ({ key: c, alias: c }));
        }
        const asM = expr.match(/^([\s\S]+?)\s+AS\s+([`"\[]?[\w]+[`"\]]?)$/i);
        const key = unquote(asM ? asM[1] : expr);
        const alias = unquote(asM ? asM[2] : key.includes('.') ? key.split('.').pop()! : key);
        return [{ key, alias }];
      });
      outCols.push(...parsed.map((p) => p.alias));
      for (const r of working) {
        const out: RowRecord = {};
        for (const p of parsed) {
          out[p.alias] = r[resolveKey(r, p.key)] ?? null;
        }
        mappedRows.push(out);
      }
    }

    let finalRows = mappedRows;
    if (isDistinct) {
      const seen = new Set<string>();
      finalRows = finalRows.filter((r) => {
        const sig = JSON.stringify(r);
        if (seen.has(sig)) return false;
        seen.add(sig);
        return true;
      });
    }
    if (limitM) {
      finalRows = finalRows.slice(0, Number(limitM[1]));
    }

    return {
      result: {
        columns: outCols,
        rows: finalRows,
        rowCount: finalRows.length,
        durationMs: elapsed(),
        statementType: 'SELECT',
        message: `${finalRows.length} row(s) returned in ${elapsed()}ms.`,
      },
    };
  }

  // DDL acknowledgement
  if (/^(CREATE|ALTER|DROP)\s+/i.test(sql)) {
    return {
      result: {
        columns: [],
        rows: [],
        rowCount: 0,
        durationMs: elapsed(),
        statementType: 'DDL',
        message: 'DDL syntax recognized. Use Reverse Engineer SQL in the Schema Designer to import CREATE TABLE statements into the visual ERD.',
      },
    };
  }

  return {
    result: {
      columns: [],
      rows: [],
      rowCount: 0,
      durationMs: elapsed(),
      statementType: 'ERROR',
      message: 'Unsupported SQL statement in browser preview.',
      error:
        'Supported statements: SELECT (with WHERE, JOIN, ORDER BY, LIMIT, aggregates), INSERT INTO, UPDATE, DELETE FROM.',
    },
  };
}
