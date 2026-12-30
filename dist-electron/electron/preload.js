"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const desktopApi = {
    isDesktop: true,
    // Legacy flat methods preserved for compatibility
    getRuntimeInfo: () => electron_1.ipcRenderer.invoke('db:get-runtime-info'),
    testConnection: (profile) => electron_1.ipcRenderer.invoke('db:test-connection', profile),
    executeQuery: (request) => electron_1.ipcRenderer.invoke('db:execute-query', request),
    listTables: (profile) => electron_1.ipcRenderer.invoke('db:list-tables', profile),
    disconnect: (profileId) => electron_1.ipcRenderer.invoke('db:disconnect', profileId),
    pickSqliteFile: () => electron_1.ipcRenderer.invoke('db:pick-sqlite-file'),
    saveProjectDialog: (defaultName, content) => electron_1.ipcRenderer.invoke('app:save-file', { defaultName, content }),
    // Structured namespaces
    db: {
        testConnection: (profile) => electron_1.ipcRenderer.invoke('db:test-connection', profile),
        connect: (profileId, profile) => electron_1.ipcRenderer.invoke('db:connect', profileId, profile),
        disconnect: (profileId) => electron_1.ipcRenderer.invoke('db:disconnect', profileId),
        executeQuery: (profileId, sql, params) => electron_1.ipcRenderer.invoke('db:execute-by-id', profileId, sql, params),
        introspectSchema: (profileId) => electron_1.ipcRenderer.invoke('db:introspect-schema', profileId),
        applyMigration: (profileId, statements) => electron_1.ipcRenderer.invoke('db:apply-migration', profileId, statements),
    },
    file: {
        openSqliteDialog: () => electron_1.ipcRenderer.invoke('db:pick-sqlite-file'),
        saveExportDialog: (defaultName, content) => electron_1.ipcRenderer.invoke('app:save-file', { defaultName, content }),
    },
    secrets: {
        savePassword: (profileId, password) => electron_1.ipcRenderer.invoke('secrets:save-password', profileId, password),
        getPassword: (profileId) => electron_1.ipcRenderer.invoke('secrets:get-password', profileId),
    },
};
electron_1.contextBridge.exposeInMainWorld('dbforge', desktopApi);
