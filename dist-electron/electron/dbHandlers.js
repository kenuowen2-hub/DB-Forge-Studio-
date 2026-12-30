"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DesktopDatabaseManager = void 0;
const node_crypto_1 = __importDefault(require("node:crypto"));
const better_sqlite3_1 = __importDefault(require("better-sqlite3"));
const mssql_1 = __importDefault(require("mssql"));
const promise_1 = __importDefault(require("mysql2/promise"));
const pg_1 = __importDefault(require("pg"));
const security_1 = require("./security");
function profileFingerprint(profile, resolvedSqlitePath) {
    const hash = node_crypto_1.default.createHash('sha256');
    hash.update(JSON.stringify({
        engine: profile.engine,
        host: profile.host,
        port: profile.port,
        database: resolvedSqlitePath ?? profile.database,
        username: profile.username,
        password: profile.password,
        ssl: profile.ssl,
        readOnly: profile.readOnly,
    }));
    return hash.digest('hex');
}
function normalizeRows(rawRows, maxRows) {
    const truncated = rawRows.length > maxRows;
    const sliced = truncated ? rawRows.slice(0, maxRows) : rawRows;
    const colSet = new Set();
    for (const row of sliced) {
        for (const key of Object.keys(row)) {
            colSet.add(key);
        }
    }
    const columns = Array.from(colSet);
    const rows = sliced.map((row) => {
        const out = {};
        for (const col of columns) {
            out[col] = (0, security_1.serializeCellValue)(row[col]);
        }
        return out;
    });
    return { columns, rows, truncated };
}
function quoteSqliteIdent(ident) {
    return `"${ident.replace(/"/g, '""')}"`;
}
class DesktopDatabaseManager {
    pools = new Map();
    userDataDir;
    approvedSqlitePaths;
    constructor(userDataDir, approvedSqlitePaths) {
        this.userDataDir = userDataDir;
        this.approvedSqlitePaths = approvedSqlitePaths;
    }
    async closeEntry(entry) {
        try {
            switch (entry.kind) {
                case 'postgres':
                    await entry.pool.end();
                    break;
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
        }
        catch {
            // Ignore close errors during teardown
        }
    }
    async disconnect(profileId) {
        const existing = this.pools.get(profileId);
        if (existing) {
            this.pools.delete(profileId);
            await this.closeEntry(existing);
        }
        return { ok: true };
    }
    async closeAll() {
        const entries = Array.from(this.pools.values());
        this.pools.clear();
        await Promise.allSettled(entries.map((entry) => this.closeEntry(entry)));
    }
    async getOrCreateConnection(profile, timeoutMs) {
        let resolvedSqlitePath;
        if (profile.engine === 'sqlite') {
            const check = (0, security_1.isAllowedSqlitePath)(profile.database, this.userDataDir, this.approvedSqlitePaths);
            if (!check.allowed || !check.resolved) {
                throw new Error(check.reason || 'SQLite file path is not allowed.');
            }
            resolvedSqlitePath = check.resolved;
        }
        const fingerprint = profileFingerprint(profile, resolvedSqlitePath);
        const existing = this.pools.get(profile.id);
        if (existing && existing.fingerprint === fingerprint) {
            if (existing.kind === 'mssql' && !existing.pool.connected) {
                await existing.pool.connect();
            }
            return existing;
        }
        if (existing) {
            this.pools.delete(profile.id);
            await this.closeEntry(existing);
        }
        let created;
        if (profile.engine === 'postgres') {
            const pool = new pg_1.default.Pool({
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
            created = { kind: 'postgres', fingerprint, pool };
        }
        else if (profile.engine === 'mysql' || profile.engine === 'mariadb') {
            const pool = promise_1.default.createPool({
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
            created = { kind: 'mysql', fingerprint, pool };
        }
        else if (profile.engine === 'mssql') {
            const pool = new mssql_1.default.ConnectionPool({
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
            created = { kind: 'mssql', fingerprint, pool };
        }
        else if (profile.engine === 'sqlite') {
            const dbPath = resolvedSqlitePath;
            const db = new better_sqlite3_1.default(dbPath, {
                readonly: profile.readOnly && dbPath !== ':memory:',
                fileMustExist: profile.readOnly && dbPath !== ':memory:',
                timeout: timeoutMs,
            });
            if (profile.readOnly) {
                db.pragma('query_only = ON');
            }
            created = { kind: 'sqlite', fingerprint, db, filePath: dbPath };
        }
        else {
            throw new Error(`Unsupported engine "${profile.engine}".`);
        }
        this.pools.set(profile.id, created);
        return created;
    }
    async testConnection(rawProfile) {
        const start = Date.now();
        const validation = (0, security_1.validateIpcProfile)(rawProfile);
        if (!validation.ok) {
            return {
                ok: false,
                engine: 'postgres',
                latencyMs: Date.now() - start,
                message: validation.error,
            };
        }
        const { profile } = validation;
        try {
            const conn = await this.getOrCreateConnection(profile, 10_000);
            let serverVersion;
            switch (conn.kind) {
                case 'postgres': {
                    const res = await conn.pool.query('SELECT version() AS version');
                    serverVersion = String(res.rows[0]?.version ?? '').split(',')[0] || 'PostgreSQL';
                    break;
                }
                case 'mysql': {
                    const [rows] = await conn.pool.execute('SELECT VERSION() AS version');
                    serverVersion = String(rows[0]?.version ?? 'MySQL');
                    break;
                }
                case 'mssql': {
                    const res = await conn.pool.request().query('SELECT @@VERSION AS version');
                    serverVersion = String(res.recordset[0]?.version ?? '').split('\n')[0] || 'SQL Server';
                    break;
                }
                case 'sqlite': {
                    const row = conn.db.prepare('SELECT sqlite_version() AS version').get();
                    serverVersion = `SQLite ${row?.version ?? ''}`.trim();
                    break;
                }
            }
            const latencyMs = Date.now() - start;
            return {
                ok: true,
                engine: profile.engine,
                latencyMs,
                serverVersion,
                message: `Connected to ${serverVersion || profile.engine} in ${latencyMs}ms.`,
            };
        }
        catch (err) {
            // Remove broken pool so the next attempt reconnects cleanly
            await this.disconnect(profile.id);
            return {
                ok: false,
                engine: profile.engine,
                latencyMs: Date.now() - start,
                message: (0, security_1.sanitizeDbError)(err, [profile.password]),
            };
        }
    }
    async executeQuery(rawRequest) {
        const start = Date.now();
        const validation = (0, security_1.validateIpcQueryRequest)(rawRequest);
        if (!validation.ok) {
            return {
                ok: false,
                columns: [],
                rows: [],
                rowCount: 0,
                truncated: false,
                durationMs: Date.now() - start,
                statementType: 'ERROR',
                message: validation.error,
                error: validation.error,
            };
        }
        const { profile, sql, params, maxRows, timeoutMs } = validation.request;
        const statementType = (0, security_1.classifySqlStatement)(sql);
        if ((0, security_1.hasMultipleStatements)(sql)) {
            const msg = 'Multiple semicolon-separated statements are disabled for safety. Run one statement at a time.';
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
        if (profile.readOnly) {
            const ro = (0, security_1.isReadOnlySqlAllowed)(sql);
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
        try {
            const conn = await this.getOrCreateConnection(profile, timeoutMs);
            const outcome = await this.runOnConnection(conn, profile.readOnly, sql, params, maxRows);
            const durationMs = Date.now() - start;
            return {
                ok: true,
                columns: outcome.columns,
                rows: outcome.rows,
                rowCount: outcome.rows.length,
                truncated: outcome.truncated,
                affectedRows: outcome.affectedRows,
                durationMs,
                statementType,
                message: outcome.rows.length > 0
                    ? `Returned ${outcome.rows.length} row(s)${outcome.truncated ? ` (truncated at ${maxRows})` : ''} in ${durationMs}ms.`
                    : outcome.affectedRows !== undefined
                        ? `${statementType} succeeded (${outcome.affectedRows} row(s) affected) in ${durationMs}ms.`
                        : `Executed ${statementType} in ${durationMs}ms.`,
            };
        }
        catch (err) {
            const errorMsg = (0, security_1.sanitizeDbError)(err, [profile.password]);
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
    async runOnConnection(conn, readOnly, sql, params, maxRows) {
        switch (conn.kind) {
            case 'postgres': {
                const client = await conn.pool.connect();
                try {
                    if (readOnly) {
                        await client.query('BEGIN READ ONLY');
                    }
                    const res = await client.query({ text: sql, values: params });
                    if (readOnly) {
                        await client.query('ROLLBACK');
                    }
                    const normalized = normalizeRows(res.rows || [], maxRows);
                    return {
                        ...normalized,
                        affectedRows: typeof res.rowCount === 'number' ? res.rowCount : undefined,
                    };
                }
                catch (err) {
                    if (readOnly) {
                        await client.query('ROLLBACK').catch(() => { });
                    }
                    throw err;
                }
                finally {
                    client.release();
                }
            }
            case 'mysql': {
                const client = await conn.pool.getConnection();
                try {
                    if (readOnly) {
                        await client.query('SET SESSION TRANSACTION READ ONLY');
                    }
                    else {
                        await client.query('SET SESSION TRANSACTION READ WRITE');
                    }
                    const [result] = await client.execute(sql, params);
                    if (Array.isArray(result)) {
                        const normalized = normalizeRows(result, maxRows);
                        return normalized;
                    }
                    const header = result;
                    return {
                        columns: [],
                        rows: [],
                        truncated: false,
                        affectedRows: typeof header.affectedRows === 'number' ? header.affectedRows : undefined,
                    };
                }
                finally {
                    client.release();
                }
            }
            case 'mssql': {
                const req = conn.pool.request();
                params.forEach((value, idx) => {
                    req.input(`p${idx}`, value);
                });
                const res = await req.query(sql);
                const recordset = res.recordset || [];
                const normalized = normalizeRows(recordset, maxRows);
                const totalAffected = Array.isArray(res.rowsAffected)
                    ? res.rowsAffected.reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0)
                    : undefined;
                return {
                    ...normalized,
                    affectedRows: totalAffected,
                };
            }
            case 'sqlite': {
                const stmt = conn.db.prepare(sql);
                if (stmt.reader) {
                    const allRows = stmt.all(...params);
                    return normalizeRows(allRows, maxRows);
                }
                const info = stmt.run(...params);
                return {
                    columns: [],
                    rows: [],
                    truncated: false,
                    affectedRows: Number(info.changes ?? 0),
                };
            }
        }
    }
    async listTables(rawProfile) {
        const validation = (0, security_1.validateIpcProfile)(rawProfile);
        if (!validation.ok) {
            return { ok: false, tables: [], columns: [], error: validation.error };
        }
        const { profile } = validation;
        try {
            const conn = await this.getOrCreateConnection(profile, security_1.DEFAULT_TIMEOUT_MS);
            const tables = [];
            const columns = [];
            switch (conn.kind) {
                case 'postgres': {
                    const tblRes = await conn.pool.query(`SELECT table_schema, table_name, table_type
             FROM information_schema.tables
             WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
             ORDER BY table_schema, table_name`);
                    for (const r of tblRes.rows) {
                        tables.push({
                            schema: String(r.table_schema),
                            name: String(r.table_name),
                            type: String(r.table_type).toUpperCase().includes('VIEW') ? 'view' : 'table',
                        });
                    }
                    const colRes = await conn.pool.query(`SELECT
               c.table_schema,
               c.table_name,
               c.column_name,
               c.data_type,
               c.is_nullable,
               c.column_default,
               EXISTS (
                 SELECT 1
                 FROM information_schema.table_constraints tc
                 JOIN information_schema.key_column_usage kcu
                   ON tc.constraint_name = kcu.constraint_name
                  AND tc.table_schema = kcu.table_schema
                 WHERE tc.constraint_type = 'PRIMARY KEY'
                   AND tc.table_schema = c.table_schema
                   AND tc.table_name = c.table_name
                   AND kcu.column_name = c.column_name
               ) AS is_pk
             FROM information_schema.columns c
             WHERE c.table_schema NOT IN ('pg_catalog', 'information_schema')
             ORDER BY c.table_schema, c.table_name, c.ordinal_position`);
                    for (const r of colRes.rows) {
                        columns.push({
                            schema: String(r.table_schema),
                            table: String(r.table_name),
                            name: String(r.column_name),
                            dataType: String(r.data_type),
                            nullable: String(r.is_nullable).toUpperCase() === 'YES',
                            isPrimaryKey: Boolean(r.is_pk),
                            defaultValue: r.column_default !== null ? String(r.column_default) : null,
                        });
                    }
                    break;
                }
                case 'mysql': {
                    const [tblRows] = await conn.pool.execute(`SELECT TABLE_NAME AS table_name, TABLE_TYPE AS table_type
             FROM information_schema.tables
             WHERE TABLE_SCHEMA = ?
             ORDER BY TABLE_NAME`, [profile.database]);
                    for (const r of tblRows) {
                        tables.push({
                            schema: profile.database,
                            name: String(r.table_name),
                            type: String(r.table_type).toUpperCase().includes('VIEW') ? 'view' : 'table',
                        });
                    }
                    const [colRows] = await conn.pool.execute(`SELECT TABLE_NAME AS table_name, COLUMN_NAME AS column_name,
                    COLUMN_TYPE AS data_type, IS_NULLABLE AS is_nullable,
                    COLUMN_KEY AS column_key, COLUMN_DEFAULT AS column_default
             FROM information_schema.columns
             WHERE TABLE_SCHEMA = ?
             ORDER BY TABLE_NAME, ORDINAL_POSITION`, [profile.database]);
                    for (const r of colRows) {
                        columns.push({
                            schema: profile.database,
                            table: String(r.table_name),
                            name: String(r.column_name),
                            dataType: String(r.data_type),
                            nullable: String(r.is_nullable).toUpperCase() === 'YES',
                            isPrimaryKey: String(r.column_key).toUpperCase() === 'PRI',
                            defaultValue: r.column_default !== null && r.column_default !== undefined
                                ? String(r.column_default)
                                : null,
                        });
                    }
                    break;
                }
                case 'mssql': {
                    const tblRes = await conn.pool.request().query(`SELECT TABLE_SCHEMA, TABLE_NAME, TABLE_TYPE
             FROM INFORMATION_SCHEMA.TABLES
             ORDER BY TABLE_SCHEMA, TABLE_NAME`);
                    for (const r of tblRes.recordset) {
                        tables.push({
                            schema: String(r.TABLE_SCHEMA),
                            name: String(r.TABLE_NAME),
                            type: String(r.TABLE_TYPE).toUpperCase().includes('VIEW') ? 'view' : 'table',
                        });
                    }
                    const colRes = await conn.pool.request().query(`SELECT
               c.TABLE_SCHEMA,
               c.TABLE_NAME,
               c.COLUMN_NAME,
               c.DATA_TYPE,
               c.IS_NULLABLE,
               c.COLUMN_DEFAULT,
               CASE WHEN pk.COLUMN_NAME IS NOT NULL THEN 1 ELSE 0 END AS IS_PK
             FROM INFORMATION_SCHEMA.COLUMNS c
             LEFT JOIN (
               SELECT ku.TABLE_SCHEMA, ku.TABLE_NAME, ku.COLUMN_NAME
               FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
               JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE ku
                 ON tc.CONSTRAINT_NAME = ku.CONSTRAINT_NAME
                AND tc.TABLE_SCHEMA = ku.TABLE_SCHEMA
               WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
             ) pk
               ON c.TABLE_SCHEMA = pk.TABLE_SCHEMA
              AND c.TABLE_NAME = pk.TABLE_NAME
              AND c.COLUMN_NAME = pk.COLUMN_NAME
             ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION`);
                    for (const r of colRes.recordset) {
                        columns.push({
                            schema: String(r.TABLE_SCHEMA),
                            table: String(r.TABLE_NAME),
                            name: String(r.COLUMN_NAME),
                            dataType: String(r.DATA_TYPE),
                            nullable: String(r.IS_NULLABLE).toUpperCase() === 'YES',
                            isPrimaryKey: Boolean(r.IS_PK),
                            defaultValue: r.COLUMN_DEFAULT !== null && r.COLUMN_DEFAULT !== undefined
                                ? String(r.COLUMN_DEFAULT)
                                : null,
                        });
                    }
                    break;
                }
                case 'sqlite': {
                    const tblRows = conn.db
                        .prepare(`SELECT name, type FROM sqlite_master
               WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%'
               ORDER BY name`)
                        .all();
                    for (const t of tblRows) {
                        tables.push({
                            name: t.name,
                            type: t.type === 'view' ? 'view' : 'table',
                        });
                        const colRows = conn.db
                            .prepare(`PRAGMA table_info(${quoteSqliteIdent(t.name)})`)
                            .all();
                        for (const c of colRows) {
                            columns.push({
                                table: t.name,
                                name: c.name,
                                dataType: c.type || 'TEXT',
                                nullable: c.notnull === 0,
                                isPrimaryKey: c.pk > 0,
                                defaultValue: c.dflt_value,
                            });
                        }
                    }
                    break;
                }
            }
            return {
                ok: true,
                tables,
                columns,
                message: `Loaded ${tables.length} object(s) and ${columns.length} column(s).`,
            };
        }
        catch (err) {
            return {
                ok: false,
                tables: [],
                columns: [],
                error: (0, security_1.sanitizeDbError)(err, [profile.password]),
            };
        }
    }
}
exports.DesktopDatabaseManager = DesktopDatabaseManager;
