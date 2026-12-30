"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const desktopApi = {
    getRuntimeInfo: () => electron_1.ipcRenderer.invoke('db:get-runtime-info'),
    testConnection: (profile) => electron_1.ipcRenderer.invoke('db:test-connection', profile),
    executeQuery: (request) => electron_1.ipcRenderer.invoke('db:execute-query', request),
    listTables: (profile) => electron_1.ipcRenderer.invoke('db:list-tables', profile),
    disconnect: (profileId) => electron_1.ipcRenderer.invoke('db:disconnect', profileId),
    pickSqliteFile: () => electron_1.ipcRenderer.invoke('db:pick-sqlite-file'),
    saveProjectDialog: (defaultName, content) => electron_1.ipcRenderer.invoke('app:save-file', { defaultName, content }),
};
electron_1.contextBridge.exposeInMainWorld('dbforge', desktopApi);
