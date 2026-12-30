import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import mssql from 'mssql';
import mysql from 'mysql2/promise';
import pg from 'pg';
import type {
  AbstractDataType,
  CanonicalSchema,
  ConnectionProfile,
  ForeignKey,
  RowRecord,
  SchemaColumn,
  SchemaIndex,
  SchemaTable,
} from '../src/types/schema';
import type {
  DbCanonicalIntrospectResponse,
  DbConnectResult,
  DbMigrationResult,
  DbQueryResponse,
  DbTestResult,
  SqlParam,
} from '../src/types/electron';
import {
  DEFAULT_MAX_ROWS,
  DEFAULT_TIMEOUT_MS,
  MAX_SQL_LENGTH,
  classifySqlStatement,
  hasMultipleStatements,
  isAllowedSqlitePath,
  isReadOnlySqlAllowed,
  sanitizeDbError,
  serializeCellValue,
  validateIpcProfile,
  validateSqlParams,
} from './security';

const TABLE_COLORS = ['#3B82F6', '#10B981', '#38BDF8', '#F59E0B', '#A78BFA', '#EC4899'];

type ManagedPool =
  | { kind: 'postgres'; fingerprint: string; profile: ConnectionProfile; pool: pg.Pool }
  | { kind: 'mysql'; fingerprint: string; profile: ConnectionProfile; pool: mysql.Pool }
  | { kind: 'mssql'; fingerprint: string; profile: ConnectionProfile; pool: mssql.ConnectionPool }
  | {
      kind: 'sqlite';
      fingerprint: string;
      profile: ConnectionProfile;
      db: Database.Database;
      filePath: string;
    };

function quoteSqliteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

function fingerprintProfile(profile: ConnectionProfile, resolvedSqlitePath?: string): string {
  const hash = crypto.createHash('sha256');
  hash.update(
    JSON.stringify({
      engine: profile.engine,
      host: profile.host,
      port: profile.port,
      database: resolvedSqlitePath ?? profile.database,
      username: profile.username,
      password: profile.password,
      ssl: profile.ssl,
      readOnly: profile.readOnly,
    })
  );
  return hash.digest('hex');
}

function mapSqlTypeToAbstract(rawType: string): { type: AbstractDataType; length?: string } {
  const clean = (rawType || 'TEXT').trim().toUpperCase();
  const lenMatch = clean.match(/\(([^)]+)\)/);
  const length = lenMatch ? lenMatch[1].trim() : undefined;

  if (clean.includes('BIGINT') || clean.includes('INT8') || clean.includes('BIGSERIAL')) {
    return { type: 'BIGINT' };
  }
  if (clean.includes('INT') || clean.includes('SERIAL')) {
    return { type: 'INT' };
  }
  if (
    clean.includes('DECIMAL') ||
    clean.includes('NUMERIC') ||
    clean.includes('FLOAT') ||
    clean.includes('DOUBLE') ||
    clean.includes('REAL') ||
    clean.includes('MONEY')
  ) {
    return { type: 'DECIMAL', length };
  }
  if (clean.includes('BOOL') || clean === 'BIT') {
    return { type: 'BOOLEAN' };
  }
  if (clean.includes('UUID') || clean.includes('UNIQUEIDENTIFIER') || clean.includes('GUID')) {
    return { type: 'UUID' };
  }
  if (clean.includes('JSON')) {
    return { type: 'JSON' };
  }
  if (clean.includes('TIMESTAMPTZ') || clean.includes('TIMESTAMP')) {
    return { type: 'TIMESTAMP' };
  }
  if (clean.includes('DATETIME')) {
    return { type: 'DATETIME' };
  }
  if (clean === 'DATE') {
    return { type: 'DATE' };
  }
  if (clean.includes('BLOB') || clean.includes('BYTEA') || clean.includes('BINARY')) {
    return { type: 'BLOB' };
  }
  if (clean.includes('TEXT') || clean.includes('CLOB')) {
    return { type: 'TEXT' };
  }
  return { type: 'VARCHAR', length: length || '255' };
}

function normalizeRows(
  rawRows: Array<Record<string, unknown>>,
  maxRows: number
): { columns: string[]; rows: RowRecord[]; truncated: boolean } {
  const truncated = rawRows.length > maxRows;
  const sliced = truncated ? rawRows.slice(0, maxRows) : rawRows;
  const colSet = new Set<string>();
  for (const row of sliced) {
    for (const key of Object.keys(row)) {
      colSet.add(key);
    }
  }
  const columns = Array.from(colSet);
  const rows: RowRecord[] = sliced.map((row) => {
    const out: RowRecord = {};
    for (const col of columns) {
      out[col] = serializeCellValue(row[col]);
    }
    return out;
  });
  return { columns, rows, truncated };
}

function makeId(prefix: string, seed: string, index: number): string {
  const slug = seed.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return `${prefix}_${slug || 'item'}_${index}`;
}

export class DbManager {
  private readonly pools = new Map<string, ManagedPool>();
  private readonly userDataDir: string;
  private readonly approvedSqlitePaths: Set<string>;

  constructor(userDataDir: string, approvedSqlitePaths: Set<string>) {
    this.userDataDir = userDataDir;
    this.approvedSqlitePaths = approvedSqlitePaths;
  }

  private async closeEntry(entry: ManagedPool): Promise<void> {
    try {
      switch (entry.kind) {
        case 'postgres':
        case 'mysql':
          await entry.pool.end();
          break;
        case 'mssql':
          await entry.pool.close();
          break;
        case 'sqlite':
          entry.db.close();
          break;
      }
    } catch {
      // Ignore teardown errors
    }
  }

  private async openPool(
    profile: ConnectionProfile,
    timeoutMs: number
  ): Promise<ManagedPool> {
    let resolvedSqlitePath: string | undefined;
    if (profile.engine === 'sqlite') {
      const check = isAllowedSqlitePath(
        profile.database,
        this.userDataDir,
        this.approvedSqlitePaths
      );
      if (!check.allowed || !check.resolved) {
        throw new Error(check.reason || 'SQLite file path is not allowed.');
      }
      resolvedSqlitePath = check.resolved;
    }

    const fingerprint = fingerprintProfile(profile, resolvedSqlitePath);
    if (profile.engine === 'postgres') {
      const pool = new pg.Pool({
        host: profile.host,
        port: profile.port,
        database: profile.database,
        user: profile.username || undefined,
        password: profile.password || undefined,
        ssl: profile.ssl ? { rejectUnauthorized: true } : false,
        max: 5,
        idleTimeoutMillis: 60_000,
        connectionTimeoutMillis: timeoutMs,
        statement_timeout: timeoutMs,
        query_timeout: timeoutMs,
        application_name: 'DBForge Studio',
      });
      return { kind: 'postgres', fingerprint, profile, pool };
    }
    if (profile.engine === 'mysql' || profile.engine === 'mariadb') {
      const pool = mysql.createPool({
        host: profile.host,
        port: profile.port,
        database: profile.database,
        user: profile.username || undefined,
        password: profile.password || undefined,
        ssl: profile.ssl ? { rejectUnauthorized: true } : undefined,
        connectionLimit: 5,
        connectTimeout: timeoutMs,
        multipleStatements: false,
        waitForConnections: true,
        queueLimit: 20,
      });
      return { kind: 'mysql', fingerprint, profile, pool };
    }
    if (profile.engine === 'mssql') {
      const pool = new mssql.ConnectionPool({
        server: profile.host,
        port: profile.port,
        database: profile.database,
        user: profile.username || undefined,
        password: profile.password || undefined,
        connectionTimeout: timeoutMs,
        requestTimeout: timeoutMs,
        pool: { max: 5, min: 0, idleTimeoutMillis: 60_000 },
        options: {
          encrypt: profile.ssl,
          trustServerCertificate: false,
          readOnlyIntent: profile.readOnly,
          appName: 'DBForge Studio',
        },
      });
      await pool.connect();
      return { kind: 'mssql', fingerprint, profile, pool };
    }
    if (profile.engine === 'sqlite') {
      const filePath = resolvedSqlitePath!;
      const db = new Database(filePath, {
        readonly: profile.readOnly && filePath !== ':memory:',
        fileMustExist: profile.readOnly && filePath !== ':memory:',
        timeout: timeoutMs,
      });
      if (profile.readOnly) {
        db.pragma('query_only = ON');
      }
      return { kind: 'sqlite', fingerprint, profile, db, filePath };
    }
    throw new Error(`Unsupported database engine "${profile.engine}".`);
  }

  private async pingEntry(entry: ManagedPool): Promise<string> {
    switch (entry.kind) {
      case 'postgres': {
        const res = await entry.pool.query('SELECT version() AS version');
        return String(res.rows[0]?.version ?? '').split(',')[0] || 'PostgreSQL';
      }
      case 'mysql': {
        const [rows] = await entry.pool.execute<mysql.RowDataPacket[]>(
          'SELECT VERSION() AS version'
        );
        return String(rows[0]?.version ?? 'MySQL');
      }
      case 'mssql': {
        const res = await entry.pool.request().query('SELECT @@VERSION AS version');
        return String(res.recordset[0]?.version ?? '').split('\n')[0] || 'SQL Server';
      }
      case 'sqlite': {
        const row = entry.db.prepare('SELECT sqlite_version() AS version').get() as
          | { version?: string }
          | undefined;
        return `SQLite ${row?.version ?? ''}`.trim();
      }
    }
  }

  async testConnection(rawProfile: unknown): Promise<DbTestResult> {
    const start = Date.now();
    const validation = validateIpcProfile(rawProfile);
    if (!validation.ok) {
      return {
        ok: false,
        engine: 'postgres',
        latencyMs: Date.now() - start,
        message: validation.error,
      };
    }

    const { profile } = validation;
    let tempPool: ManagedPool | null = null;
    try {
      tempPool = await this.openPool(profile, 10_000);
      const serverVersion = await this.pingEntry(tempPool);
      const latencyMs = Date.now() - start;
      return {
        ok: true,
        engine: profile.engine,
        latencyMs,
        serverVersion,
        message: `Connected to ${serverVersion} in ${latencyMs}ms.`,
      };
    } catch (err) {
      return {
        ok: false,
        engine: profile.engine,
        latencyMs: Date.now() - start,
        message: sanitizeDbError(err, [profile.password]),
      };
    } finally {
      if (tempPool) {
        await this.closeEntry(tempPool);
      }
    }
  }

  async connect(rawProfileId: unknown, rawProfile: unknown): Promise<DbConnectResult> {
    const start = Date.now();
    const profileId = typeof rawProfileId === 'string' ? rawProfileId.trim() : '';
    if (!profileId || profileId.length > 128) {
      return {
        ok: false,
        profileId: '',
        latencyMs: Date.now() - start,
        message: 'A valid profileId is required.',
      };
    }

    const validation = validateIpcProfile(rawProfile);
    if (!validation.ok) {
      return {
        ok: false,
        profileId,
        latencyMs: Date.now() - start,
        message: validation.error,
      };
    }

    const profile: ConnectionProfile = { ...validation.profile, id: profileId };
    try {
      const existing = this.pools.get(profileId);
      if (existing) {
        this.pools.delete(profileId);
        await this.closeEntry(existing);
      }
      const entry = await this.openPool(profile, DEFAULT_TIMEOUT_MS);
      const serverVersion = await this.pingEntry(entry);
      this.pools.set(profileId, entry);
      const latencyMs = Date.now() - start;
      return {
        ok: true,
        profileId,
        engine: profile.engine,
        serverVersion,
        latencyMs,
        message: `Connected to ${serverVersion} in ${latencyMs}ms.`,
      };
    } catch (err) {
      return {
        ok: false,
        profileId,
        engine: profile.engine,
        latencyMs: Date.now() - start,
        message: sanitizeDbError(err, [profile.password]),
      };
    }
  }

  async disconnect(profileId: string): Promise<{ ok: boolean }> {
    const existing = this.pools.get(profileId);
    if (existing) {
      this.pools.delete(profileId);
      await this.closeEntry(existing);
    }
    return { ok: true };
  }

  async closeAll(): Promise<void> {
    const entries = Array.from(this.pools.values());
    this.pools.clear();
    await Promise.allSettled(entries.map((entry) => this.closeEntry(entry)));
  }

  async executeQuery(
    rawProfileId: unknown,
    rawSql: unknown,
    rawParams?: unknown
  ): Promise<DbQueryResponse> {
    const start = Date.now();
    const profileId = typeof rawProfileId === 'string' ? rawProfileId.trim() : '';
    const entry = this.pools.get(profileId);
    if (!entry) {
      const msg = 'No active database connection for this profile. Connect first.';
      return {
        ok: false,
        columns: [],
        rows: [],
        rowCount: 0,
        truncated: false,
        durationMs: Date.now() - start,
        statementType: 'ERROR',
        message: msg,
        error: msg,
      };
    }

    if (typeof rawSql !== 'string' || !rawSql.trim()) {
      const msg = 'SQL statement cannot be empty.';
      return {
        ok: false,
        columns: [],
        rows: [],
        rowCount: 0,
        truncated: false,
        durationMs: Date.now() - start,
        statementType: 'ERROR',
        message: msg,
        error: msg,
      };
    }
    const sql = rawSql.trim();
    if (sql.length > MAX_SQL_LENGTH) {
      const msg = `SQL statement exceeds maximum length (${MAX_SQL_LENGTH} characters).`;
      return {
        ok: false,
        columns: [],
        rows: [],
        rowCount: 0,
        truncated: false,
        durationMs: Date.now() - start,
        statementType: 'ERROR',
        message: msg,
        error: msg,
      };
    }

    const paramsCheck = validateSqlParams(rawParams);
    if (!paramsCheck.ok) {
      return {
        ok: false,
        columns: [],
        rows: [],
        rowCount: 0,
        truncated: false,
        durationMs: Date.now() - start,
        statementType: 'ERROR',
        message: paramsCheck.error,
        error: paramsCheck.error,
      };
    }

    if (hasMultipleStatements(sql)) {
      const msg = 'Multiple semicolon-separated statements are disabled for safety.';
      return {
        ok: false,
        columns: [],
        rows: [],
        rowCount: 0,
        truncated: false,
        durationMs: Date.now() - start,
        statementType: 'ERROR',
        message: msg,
        error: msg,
      };
    }

    if (entry.profile.readOnly) {
      const ro = isReadOnlySqlAllowed(sql);
      if (!ro.allowed) {
        const msg = ro.reason || 'Write operations are blocked in Read-Only Safety Mode.';
        return {
          ok: false,
          columns: [],
          rows: [],
          rowCount: 0,
          truncated: false,
          durationMs: Date.now() - start,
          statementType: 'ERROR',
          message: msg,
          error: msg,
        };
      }
    }

    const params: SqlParam[] = paramsCheck.params;
    const statementType = classifySqlStatement(sql);
    try {
      let columns: string[] = [];
      let rows: RowRecord[] = [];
      let truncated = false;
      let affectedRows: number | undefined;

      switch (entry.kind) {
        case 'postgres': {
          const client = await entry.pool.connect();
          try {
            if (entry.profile.readOnly) await client.query('BEGIN READ ONLY');
            const res = await client.query({ text: sql, values: params });
            if (entry.profile.readOnly) await client.query('ROLLBACK');
            const norm = normalizeRows(
              (res.rows as Array<Record<string, unknown>>) || [],
              DEFAULT_MAX_ROWS
            );
            columns = norm.columns;
            rows = norm.rows;
            truncated = norm.truncated;
            affectedRows = typeof res.rowCount === 'number' ? res.rowCount : undefined;
          } catch (err) {
            if (entry.profile.readOnly) {
              await client.query('ROLLBACK').catch(() => {});
            }
            throw err;
          } finally {
            client.release();
          }
          break;
        }
        case 'mysql': {
          const client = await entry.pool.getConnection();
          try {
            await client.query(
              entry.profile.readOnly
                ? 'SET SESSION TRANSACTION READ ONLY'
                : 'SET SESSION TRANSACTION READ WRITE'
            );
            const [result] = await client.execute(sql, params);
            if (Array.isArray(result)) {
              const norm = normalizeRows(
                result as Array<Record<string, unknown>>,
                DEFAULT_MAX_ROWS
              );
              columns = norm.columns;
              rows = norm.rows;
              truncated = norm.truncated;
            } else {
              const header = result as mysql.ResultSetHeader;
              affectedRows =
                typeof header.affectedRows === 'number' ? header.affectedRows : undefined;
            }
          } finally {
            client.release();
          }
          break;
        }
        case 'mssql': {
          const req = entry.pool.request();
          params.forEach((value, idx) => req.input(`p${idx}`, value));
          const res = await req.query(sql);
          const norm = normalizeRows(
            (res.recordset as Array<Record<string, unknown>>) || [],
            DEFAULT_MAX_ROWS
          );
          columns = norm.columns;
          rows = norm.rows;
          truncated = norm.truncated;
          affectedRows = Array.isArray(res.rowsAffected)
            ? res.rowsAffected.reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0)
            : undefined;
          break;
        }
        case 'sqlite': {
          const stmt = entry.db.prepare(sql);
          if (stmt.reader) {
            const norm = normalizeRows(
              stmt.all(...params) as Array<Record<string, unknown>>,
              DEFAULT_MAX_ROWS
            );
            columns = norm.columns;
            rows = norm.rows;
            truncated = norm.truncated;
          } else {
            const info = stmt.run(...params);
            affectedRows = Number(info.changes ?? 0);
          }
          break;
        }
      }

      const durationMs = Date.now() - start;
      return {
        ok: true,
        columns,
        rows,
        rowCount: rows.length,
        truncated,
        affectedRows,
        durationMs,
        statementType,
        message:
          rows.length > 0
            ? `Returned ${rows.length} row(s)${truncated ? ` (truncated at ${DEFAULT_MAX_ROWS})` : ''} in ${durationMs}ms.`
            : affectedRows !== undefined
              ? `${statementType} succeeded (${affectedRows} row(s) affected) in ${durationMs}ms.`
              : `Executed ${statementType} in ${durationMs}ms.`,
      };
    } catch (err) {
      const errorMsg = sanitizeDbError(err, [entry.profile.password]);
      return {
        ok: false,
        columns: [],
        rows: [],
        rowCount: 0,
        truncated: false,
        durationMs: Date.now() - start,
        statementType: 'ERROR',
        message: `Query failed: ${errorMsg}`,
        error: errorMsg,
      };
    }
  }

  async introspectSchema(rawProfileId: unknown): Promise<DbCanonicalIntrospectResponse> {
    const profileId = typeof rawProfileId === 'string' ? rawProfileId.trim() : '';
    const entry = this.pools.get(profileId);
    if (!entry) {
      return { ok: false, error: 'No active database connection for this profile. Connect first.' };
    }

    try {
      const tables: SchemaTable[] = [];
      const foreignKeys: ForeignKey[] = [];
      const tableMap = new Map<string, SchemaTable>();

      const addTable = (name: string, index: number): SchemaTable => {
        const key = name.toLowerCase();
        const existing = tableMap.get(key);
        if (existing) return existing;
        const tbl: SchemaTable = {
          id: makeId('tbl', name, index),
          name,
          x: 60 + (index % 3) * 340,
          y: 60 + Math.floor(index / 3) * 310,
          color: TABLE_COLORS[index % TABLE_COLORS.length],
          columns: [],
          indexes: [],
          uniqueConstraints: [],
          checks: [],
        };
        tableMap.set(key, tbl);
        tables.push(tbl);
        return tbl;
      };

      switch (entry.kind) {
        case 'postgres': {
          const tblRes = await entry.pool.query(
            `SELECT table_name FROM information_schema.tables
             WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
             ORDER BY table_name`
          );
          tblRes.rows.forEach((r, idx) => addTable(String(r.table_name), idx));

          const colRes = await entry.pool.query(
            `SELECT c.table_name, c.column_name, c.data_type, c.character_maximum_length,
                    c.is_nullable, c.column_default,
                    EXISTS (
                      SELECT 1 FROM information_schema.table_constraints tc
                      JOIN information_schema.key_column_usage kcu
                        ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
                      WHERE tc.constraint_type = 'PRIMARY KEY'
                        AND tc.table_schema = c.table_schema
                        AND tc.table_name = c.table_name
                        AND kcu.column_name = c.column_name
                    ) AS is_pk
             FROM information_schema.columns c
             WHERE c.table_schema = 'public'
             ORDER BY c.table_name, c.ordinal_position`
          );
          colRes.rows.forEach((r, idx) => {
            const tbl = tableMap.get(String(r.table_name).toLowerCase());
            if (!tbl) return;
            const mapped = mapSqlTypeToAbstract(String(r.data_type));
            const isPk = Boolean(r.is_pk);
            const col: SchemaColumn = {
              id: makeId('col', `${tbl.name}_${r.column_name}`, idx),
              name: String(r.column_name),
              type: mapped.type,
              length:
                r.character_maximum_length !== null && r.character_maximum_length !== undefined
                  ? String(r.character_maximum_length)
                  : mapped.length,
              primaryKey: isPk,
              notNull: String(r.is_nullable).toUpperCase() === 'NO' || isPk,
              unique: isPk,
              autoIncrement: String(r.column_default ?? '').toLowerCase().includes('nextval('),
              defaultValue: r.column_default !== null ? String(r.column_default) : undefined,
            };
            tbl.columns.push(col);
          });

          const fkRes = await entry.pool.query(
            `SELECT tc.constraint_name, kcu.table_name AS src_table, kcu.column_name AS src_col,
                    ccu.table_name AS tgt_table, ccu.column_name AS tgt_col
             FROM information_schema.table_constraints tc
             JOIN information_schema.key_column_usage kcu
               ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
             JOIN information_schema.constraint_column_usage ccu
               ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
             WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'`
          );
          fkRes.rows.forEach((r, idx) => {
            const src = tableMap.get(String(r.src_table).toLowerCase());
            const tgt = tableMap.get(String(r.tgt_table).toLowerCase());
            if (!src || !tgt) return;
            foreignKeys.push({
              id: makeId('fk', String(r.constraint_name), idx),
              name: String(r.constraint_name),
              sourceTableId: src.id,
              sourceColumn: String(r.src_col),
              targetTableId: tgt.id,
              targetColumn: String(r.tgt_col),
              cardinality: '1:N',
              onDelete: 'RESTRICT',
              onUpdate: 'CASCADE',
            });
          });
          break;
        }

        case 'mysql': {
          const [tblRows] = await entry.pool.execute<mysql.RowDataPacket[]>(
            `SELECT TABLE_NAME AS table_name FROM information_schema.tables
             WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'
             ORDER BY TABLE_NAME`,
            [entry.profile.database]
          );
          tblRows.forEach((r, idx) => addTable(String(r.table_name), idx));

          const [colRows] = await entry.pool.execute<mysql.RowDataPacket[]>(
            `SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name,
                    COLUMN_TYPE AS data_type, IS_NULLABLE AS is_nullable,
                    COLUMN_KEY AS column_key, COLUMN_DEFAULT AS column_default,
                    EXTRA AS extra
             FROM information_schema.columns
             WHERE TABLE_SCHEMA = ?
             ORDER BY TABLE_NAME, ORDINAL_POSITION`,
            [entry.profile.database]
          );
          colRows.forEach((r, idx) => {
            const tbl = tableMap.get(String(r.table_name).toLowerCase());
            if (!tbl) return;
            const mapped = mapSqlTypeToAbstract(String(r.data_type));
            const isPk = String(r.column_key).toUpperCase() === 'PRI';
            tbl.columns.push({
              id: makeId('col', `${tbl.name}_${r.column_name}`, idx),
              name: String(r.column_name),
              type: mapped.type,
              length: mapped.length,
              primaryKey: isPk,
              notNull: String(r.is_nullable).toUpperCase() === 'NO' || isPk,
              unique: isPk || String(r.column_key).toUpperCase() === 'UNI',
              autoIncrement: String(r.extra ?? '').toLowerCase().includes('auto_increment'),
              defaultValue:
                r.column_default !== null && r.column_default !== undefined
                  ? String(r.column_default)
                  : undefined,
            });
          });

          const [fkRows] = await entry.pool.execute<mysql.RowDataPacket[]>(
            `SELECT CONSTRAINT_NAME AS name, TABLE_NAME AS src_table, COLUMN_NAME AS src_col,
                    REFERENCED_TABLE_NAME AS tgt_table, REFERENCED_COLUMN_NAME AS tgt_col
             FROM information_schema.KEY_COLUMN_USAGE
             WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL`,
            [entry.profile.database]
          );
          fkRows.forEach((r, idx) => {
            const src = tableMap.get(String(r.src_table).toLowerCase());
            const tgt = tableMap.get(String(r.tgt_table).toLowerCase());
            if (!src || !tgt) return;
            foreignKeys.push({
              id: makeId('fk', String(r.name), idx),
              name: String(r.name),
              sourceTableId: src.id,
              sourceColumn: String(r.src_col),
              targetTableId: tgt.id,
              targetColumn: String(r.tgt_col),
              cardinality: '1:N',
              onDelete: 'RESTRICT',
              onUpdate: 'CASCADE',
            });
          });
          break;
        }

        case 'mssql': {
          const tblRes = await entry.pool.request().query(
            `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
             WHERE TABLE_TYPE = 'BASE TABLE'
             ORDER BY TABLE_NAME`
          );
          tblRes.recordset.forEach((r, idx) => addTable(String(r.TABLE_NAME), idx));

          const colRes = await entry.pool.request().query(
            `SELECT c.TABLE_NAME, c.COLUMN_NAME, c.DATA_TYPE, c.CHARACTER_MAXIMUM_LENGTH,
                    c.IS_NULLABLE, c.COLUMN_DEFAULT,
                    CASE WHEN pk.COLUMN_NAME IS NOT NULL THEN 1 ELSE 0 END AS IS_PK
             FROM INFORMATION_SCHEMA.COLUMNS c
             LEFT JOIN (
               SELECT ku.TABLE_SCHEMA, ku.TABLE_NAME, ku.COLUMN_NAME
               FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
               JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE ku
                 ON tc.CONSTRAINT_NAME = ku.CONSTRAINT_NAME AND tc.TABLE_SCHEMA = ku.TABLE_SCHEMA
               WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
             ) pk
               ON c.TABLE_SCHEMA = pk.TABLE_SCHEMA
              AND c.TABLE_NAME = pk.TABLE_NAME
              AND c.COLUMN_NAME = pk.COLUMN_NAME
             ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION`
          );
          colRes.recordset.forEach((r, idx) => {
            const tbl = tableMap.get(String(r.TABLE_NAME).toLowerCase());
            if (!tbl) return;
            const mapped = mapSqlTypeToAbstract(String(r.DATA_TYPE));
            const isPk = Boolean(r.IS_PK);
            tbl.columns.push({
              id: makeId('col', `${tbl.name}_${r.COLUMN_NAME}`, idx),
              name: String(r.COLUMN_NAME),
              type: mapped.type,
              length:
                r.CHARACTER_MAXIMUM_LENGTH !== null &&
                r.CHARACTER_MAXIMUM_LENGTH !== undefined &&
                Number(r.CHARACTER_MAXIMUM_LENGTH) > 0
                  ? String(r.CHARACTER_MAXIMUM_LENGTH)
                  : mapped.length,
              primaryKey: isPk,
              notNull: String(r.IS_NULLABLE).toUpperCase() === 'NO' || isPk,
              unique: isPk,
              autoIncrement: false,
              defaultValue:
                r.COLUMN_DEFAULT !== null && r.COLUMN_DEFAULT !== undefined
                  ? String(r.COLUMN_DEFAULT)
                  : undefined,
            });
          });
          break;
        }

        case 'sqlite': {
          const tblRows = entry.db
            .prepare(
              `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
            )
            .all() as Array<{ name: string }>;

          tblRows.forEach((t, idx) => addTable(t.name, idx));

          for (const tbl of tables) {
            const colRows = entry.db
              .prepare(`PRAGMA table_info(${quoteSqliteIdent(tbl.name)})`)
              .all() as Array<{
              cid: number;
              name: string;
              type: string;
              notnull: number;
              dflt_value: string | null;
              pk: number;
            }>;

            for (const c of colRows) {
              const mapped = mapSqlTypeToAbstract(c.type || 'TEXT');
              const isPk = c.pk > 0;
              tbl.columns.push({
                id: makeId('col', `${tbl.name}_${c.name}`, c.cid),
                name: c.name,
                type: mapped.type,
                length: mapped.length,
                primaryKey: isPk,
                notNull: c.notnull > 0 || isPk,
                unique: isPk,
                autoIncrement: isPk && mapped.type === 'INT',
                defaultValue: c.dflt_value ?? undefined,
              });
            }

            const idxRows = entry.db
              .prepare(`PRAGMA index_list(${quoteSqliteIdent(tbl.name)})`)
              .all() as Array<{ name: string; unique: number }>;
            idxRows.forEach((idxInfo, i) => {
              const infoRows = entry.db
                .prepare(`PRAGMA index_info(${quoteSqliteIdent(idxInfo.name)})`)
                .all() as Array<{ name: string }>;
              const cols = infoRows.map((x) => x.name).filter(Boolean);
              if (cols.length > 0) {
                const indexSpec: SchemaIndex = {
                  id: makeId('idx', idxInfo.name, i),
                  name: idxInfo.name,
                  columns: cols,
                  unique: idxInfo.unique === 1,
                  type: 'BTREE',
                };
                tbl.indexes.push(indexSpec);
              }
            });
          }

          let fkCounter = 0;
          for (const tbl of tables) {
            const fkRows = entry.db
              .prepare(`PRAGMA foreign_key_list(${quoteSqliteIdent(tbl.name)})`)
              .all() as Array<{
              table: string;
              from: string;
              to: string;
              on_delete: string;
              on_update: string;
            }>;
            for (const fk of fkRows) {
              const tgt = tableMap.get(fk.table.toLowerCase());
              if (!tgt) continue;
              foreignKeys.push({
                id: makeId('fk', `${tbl.name}_${fk.from}`, fkCounter++),
                name: `fk_${tbl.name}_${fk.from}`,
                sourceTableId: tbl.id,
                sourceColumn: fk.from,
                targetTableId: tgt.id,
                targetColumn: fk.to || 'id',
                cardinality: '1:N',
                onDelete:
                  fk.on_delete === 'CASCADE' ||
                  fk.on_delete === 'SET NULL' ||
                  fk.on_delete === 'RESTRICT' ||
                  fk.on_delete === 'NO ACTION'
                    ? fk.on_delete
                    : 'RESTRICT',
                onUpdate:
                  fk.on_update === 'CASCADE' ||
                  fk.on_update === 'SET NULL' ||
                  fk.on_update === 'RESTRICT' ||
                  fk.on_update === 'NO ACTION'
                    ? fk.on_update
                    : 'CASCADE',
              });
            }
          }
          break;
        }
      }

      const schema: CanonicalSchema = {
        tables,
        foreignKeys,
        enums: [],
        views: [],
      };
      return {
        ok: true,
        schema,
        message: `Introspected ${tables.length} table(s) and ${foreignKeys.length} relationship(s).`,
      };
    } catch (err) {
      return {
        ok: false,
        error: sanitizeDbError(err, [entry.profile.password]),
      };
    }
  }

  async applyMigrationSql(
    rawProfileId: unknown,
    rawStatements: unknown
  ): Promise<DbMigrationResult> {
    const start = Date.now();
    const profileId = typeof rawProfileId === 'string' ? rawProfileId.trim() : '';
    const entry = this.pools.get(profileId);
    if (!entry) {
      return {
        ok: false,
        appliedCount: 0,
        rolledBack: false,
        durationMs: Date.now() - start,
        message: 'No active database connection for this profile.',
        error: 'Connect to the database before applying migrations.',
      };
    }
    if (entry.profile.readOnly) {
      return {
        ok: false,
        appliedCount: 0,
        rolledBack: false,
        durationMs: Date.now() - start,
        message: 'Migration blocked in Read-Only Safety Mode.',
        error: 'Disable Read-Only Safety Mode on this connection profile to run migrations.',
      };
    }
    if (!Array.isArray(rawStatements) || rawStatements.length === 0) {
      return {
        ok: false,
        appliedCount: 0,
        rolledBack: false,
        durationMs: Date.now() - start,
        message: 'No migration statements provided.',
        error: 'Provide at least one SQL statement to apply.',
      };
    }

    const statements: string[] = [];
    for (const item of rawStatements) {
      if (typeof item !== 'string') {
        return {
          ok: false,
          appliedCount: 0,
          rolledBack: false,
          durationMs: Date.now() - start,
          message: 'Migration statement must be a string.',
          error: 'Invalid statement entry.',
        };
      }
      const trimmed = item.trim();
      if (!trimmed) continue;
      if (trimmed.length > MAX_SQL_LENGTH || hasMultipleStatements(trimmed)) {
        return {
          ok: false,
          appliedCount: 0,
          rolledBack: false,
          durationMs: Date.now() - start,
          message: 'Each migration entry must be a single bounded SQL statement.',
          error: 'Unsafe or oversized migration statement rejected.',
        };
      }
      statements.push(trimmed);
    }

    if (statements.length === 0) {
      return {
        ok: false,
        appliedCount: 0,
        rolledBack: false,
        durationMs: Date.now() - start,
        message: 'All provided migration statements were empty.',
        error: 'Nothing to execute.',
      };
    }

    let rolledBack = false;
    try {
      switch (entry.kind) {
        case 'postgres': {
          const client = await entry.pool.connect();
          try {
            await client.query('BEGIN');
            for (const stmt of statements) {
              await client.query(stmt);
            }
            await client.query('COMMIT');
          } catch (err) {
            rolledBack = true;
            await client.query('ROLLBACK').catch(() => {});
            throw err;
          } finally {
            client.release();
          }
          break;
        }
        case 'mysql': {
          const client = await entry.pool.getConnection();
          try {
            await client.beginTransaction();
            for (const stmt of statements) {
              await client.query(stmt);
            }
            await client.commit();
          } catch (err) {
            rolledBack = true;
            await client.rollback().catch(() => {});
            throw err;
          } finally {
            client.release();
          }
          break;
        }
        case 'mssql': {
          const tx = new mssql.Transaction(entry.pool);
          await tx.begin();
          try {
            for (const stmt of statements) {
              await new mssql.Request(tx).query(stmt);
            }
            await tx.commit();
          } catch (err) {
            rolledBack = true;
            await tx.rollback().catch(() => {});
            throw err;
          }
          break;
        }
        case 'sqlite': {
          const runTx = entry.db.transaction((stmts: string[]) => {
            for (const stmt of stmts) {
              entry.db.prepare(stmt).run();
            }
          });
          try {
            runTx(statements);
          } catch (err) {
            rolledBack = true;
            throw err;
          }
          break;
        }
      }

      const durationMs = Date.now() - start;
      return {
        ok: true,
        appliedCount: statements.length,
        rolledBack: false,
        durationMs,
        message: `Applied ${statements.length} migration statement(s) in ${durationMs}ms.`,
      };
    } catch (err) {
      const errorMsg = sanitizeDbError(err, [entry.profile.password]);
      return {
        ok: false,
        appliedCount: 0,
        rolledBack,
        durationMs: Date.now() - start,
        message: rolledBack
          ? `Migration failed and was rolled back: ${errorMsg}`
          : `Migration failed: ${errorMsg}`,
        error: errorMsg,
      };
    }
  }
}
