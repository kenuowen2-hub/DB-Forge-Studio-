"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_PORTS = exports.CARDINALITIES = exports.REFERENTIAL_ACTIONS = exports.DIALECT_OPTIONS = exports.ABSTRACT_DATA_TYPES = void 0;
exports.createId = createId;
exports.getPrimaryKeyColumns = getPrimaryKeyColumns;
exports.ABSTRACT_DATA_TYPES = [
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
exports.DIALECT_OPTIONS = [
    { id: 'postgres', label: 'PostgreSQL', shortLabel: 'PostgreSQL' },
    { id: 'mysql', label: 'MySQL', shortLabel: 'MySQL' },
    { id: 'mariadb', label: 'MariaDB', shortLabel: 'MariaDB' },
    { id: 'sqlite', label: 'SQLite', shortLabel: 'SQLite' },
    { id: 'mssql', label: 'SQL Server (MSSQL)', shortLabel: 'SQL Server' },
    { id: 'oracle', label: 'Oracle', shortLabel: 'Oracle' },
];
exports.REFERENTIAL_ACTIONS = [
    'CASCADE',
    'SET NULL',
    'RESTRICT',
    'NO ACTION',
];
exports.CARDINALITIES = ['1:1', '1:N', 'N:M'];
exports.DEFAULT_PORTS = {
    postgres: 5432,
    mysql: 3306,
    mariadb: 3306,
    sqlite: 0,
    mssql: 1433,
    oracle: 1521,
    mongodb: 27017,
    redis: 6379,
};
function createId(prefix = 'id') {
    return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}
function getPrimaryKeyColumns(table) {
    return table.columns.filter((c) => c.primaryKey);
}
