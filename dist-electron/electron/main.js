"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const electron_1 = require("electron");
const dbHandlers_1 = require("./dbHandlers");
const dbManager_1 = require("./dbManager");
const security_1 = require("./security");
let mainWindow = null;
const approvedSqlitePaths = new Set();
let legacyDbManager = null;
let unifiedDbManager = null;
const FORBIDDEN_SECRET_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function isValidSecretKey(raw) {
    if (typeof raw !== 'string')
        return false;
    const trimmed = raw.trim();
    return trimmed.length > 0 && trimmed.length <= 128 && !FORBIDDEN_SECRET_KEYS.has(trimmed);
}
function getSecretsFilePath() {
    return node_path_1.default.join(electron_1.app.getPath('userData'), 'secrets.enc.json');
}
async function readSecretsMap() {
    const map = Object.create(null);
    try {
        const raw = await promises_1.default.readFile(getSecretsFilePath(), 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            for (const [k, v] of Object.entries(parsed)) {
                if (isValidSecretKey(k) && typeof v === 'string') {
                    map[k] = v;
                }
            }
        }
    }
    catch {
        // Missing or unreadable file starts empty
    }
    return map;
}
async function writeSecretsMap(map) {
    await promises_1.default.mkdir(node_path_1.default.dirname(getSecretsFilePath()), { recursive: true });
    await promises_1.default.writeFile(getSecretsFilePath(), JSON.stringify(map), { encoding: 'utf8', mode: 0o600 });
}
function resolveDevUrl() {
    const candidate = process.env.ELECTRON_DEV_URL?.trim();
    if (!candidate)
        return undefined;
    try {
        const parsed = new URL(candidate);
        if (parsed.protocol === 'http:' &&
            (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
            return parsed.toString();
        }
    }
    catch {
        return undefined;
    }
    return undefined;
}
const DEV_URL = resolveDevUrl();
function assertTrustedSender(event) {
    const senderUrl = event.senderFrame?.url || '';
    if (!(0, security_1.isAllowedSenderUrl)(senderUrl, DEV_URL)) {
        throw new Error('Unauthorized IPC caller origin.');
    }
}
function createMainWindow() {
    const win = new electron_1.BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: 1024,
        minHeight: 640,
        backgroundColor: '#0B0E14',
        title: 'DBForge Studio',
        autoHideMenuBar: true,
        webPreferences: {
            preload: node_path_1.default.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
            allowRunningInsecureContent: false,
            spellcheck: false,
        },
    });
    // Block unexpected popup windows and external navigation
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, targetUrl) => {
        if (!(0, security_1.isAllowedSenderUrl)(targetUrl, DEV_URL)) {
            event.preventDefault();
        }
    });
    if (DEV_URL) {
        void win.loadURL(DEV_URL);
    }
    else {
        void win.loadFile(node_path_1.default.join(__dirname, '..', '..', 'dist', 'index.html'));
    }
    win.on('closed', () => {
        mainWindow = null;
    });
    return win;
}
function registerIpcHandlers(manager, dbMgr) {
    electron_1.ipcMain.handle('db:get-runtime-info', (event) => {
        assertTrustedSender(event);
        return {
            isElectron: true,
            platform: process.platform,
            arch: process.arch,
            versions: {
                electron: process.versions.electron,
                node: process.versions.node,
                chrome: process.versions.chrome,
            },
            engines: ['postgres', 'mysql', 'mariadb', 'mssql', 'sqlite'],
        };
    });
    electron_1.ipcMain.handle('db:test-connection', async (event, profile) => {
        assertTrustedSender(event);
        return dbMgr.testConnection(profile);
    });
    electron_1.ipcMain.handle('db:connect', async (event, profileId, profile) => {
        assertTrustedSender(event);
        return dbMgr.connect(profileId, profile);
    });
    electron_1.ipcMain.handle('db:execute-query', async (event, request) => {
        assertTrustedSender(event);
        return manager.executeQuery(request);
    });
    electron_1.ipcMain.handle('db:execute-by-id', async (event, profileId, sql, params) => {
        assertTrustedSender(event);
        return dbMgr.executeQuery(profileId, sql, params);
    });
    electron_1.ipcMain.handle('db:list-tables', async (event, profile) => {
        assertTrustedSender(event);
        return manager.listTables(profile);
    });
    electron_1.ipcMain.handle('db:introspect-schema', async (event, profileId) => {
        assertTrustedSender(event);
        return dbMgr.introspectSchema(profileId);
    });
    electron_1.ipcMain.handle('db:apply-migration', async (event, profileId, statements) => {
        assertTrustedSender(event);
        return dbMgr.applyMigrationSql(profileId, statements);
    });
    electron_1.ipcMain.handle('db:disconnect', async (event, profileId) => {
        assertTrustedSender(event);
        if (typeof profileId !== 'string' || !profileId.trim()) {
            return { ok: false };
        }
        const cleanId = profileId.trim();
        await manager.disconnect(cleanId);
        await dbMgr.disconnect(cleanId);
        return { ok: true };
    });
    electron_1.ipcMain.handle('db:pick-sqlite-file', async (event) => {
        assertTrustedSender(event);
        const parent = electron_1.BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
        const dialogOptions = {
            title: 'Select SQLite Database File',
            properties: ['openFile'],
            filters: [
                { name: 'SQLite Database', extensions: ['db', 'sqlite', 'sqlite3', 's3db', 'db3'] },
                { name: 'All Files', extensions: ['*'] },
            ],
        };
        const result = parent
            ? await electron_1.dialog.showOpenDialog(parent, dialogOptions)
            : await electron_1.dialog.showOpenDialog(dialogOptions);
        if (result.canceled || result.filePaths.length === 0) {
            return null;
        }
        const resolved = node_path_1.default.resolve(result.filePaths[0]);
        approvedSqlitePaths.add(resolved);
        return resolved;
    });
    electron_1.ipcMain.handle('app:save-file', async (event, payload) => {
        assertTrustedSender(event);
        if (typeof payload !== 'object' ||
            payload === null ||
            typeof payload.defaultName !== 'string' ||
            typeof payload.content !== 'string') {
            return { ok: false, error: 'Invalid save payload.' };
        }
        const rawName = node_path_1.default.basename(payload.defaultName);
        const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'export.json';
        const content = payload.content;
        const parent = electron_1.BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
        const saveOptions = {
            title: 'Save File',
            defaultPath: node_path_1.default.join(electron_1.app.getPath('documents'), safeName),
        };
        const result = parent
            ? await electron_1.dialog.showSaveDialog(parent, saveOptions)
            : await electron_1.dialog.showSaveDialog(saveOptions);
        if (result.canceled || !result.filePath) {
            return { ok: false, canceled: true };
        }
        await promises_1.default.writeFile(result.filePath, content, 'utf8');
        return { ok: true, filePath: result.filePath };
    });
    electron_1.ipcMain.handle('secrets:save-password', async (event, profileId, password) => {
        assertTrustedSender(event);
        if (!isValidSecretKey(profileId)) {
            return { ok: false, error: 'Invalid profile ID for secret storage.' };
        }
        if (typeof password !== 'string' || password.length > 1024) {
            return { ok: false, error: 'Invalid password payload.' };
        }
        if (!electron_1.safeStorage.isEncryptionAvailable()) {
            return { ok: false, error: 'OS credential encryption is unavailable.' };
        }
        try {
            const secrets = await readSecretsMap();
            const key = profileId.trim();
            if (password.length === 0) {
                delete secrets[key];
            }
            else {
                const encrypted = electron_1.safeStorage.encryptString(password);
                secrets[key] = encrypted.toString('base64');
            }
            await writeSecretsMap(secrets);
            return { ok: true };
        }
        catch {
            return { ok: false, error: 'Failed to encrypt and save credential.' };
        }
    });
    electron_1.ipcMain.handle('secrets:get-password', async (event, profileId) => {
        assertTrustedSender(event);
        if (!isValidSecretKey(profileId)) {
            return { ok: false, error: 'Invalid profile ID.' };
        }
        if (!electron_1.safeStorage.isEncryptionAvailable()) {
            return { ok: false, error: 'OS credential encryption is unavailable.' };
        }
        try {
            const secrets = await readSecretsMap();
            const encoded = secrets[profileId.trim()];
            if (!encoded)
                return { ok: true, password: null };
            const buf = Buffer.from(encoded, 'base64');
            return { ok: true, password: electron_1.safeStorage.decryptString(buf) };
        }
        catch {
            return { ok: false, error: 'Failed to decrypt stored credential.' };
        }
    });
}
electron_1.app.whenReady().then(() => {
    const userDataDir = electron_1.app.getPath('userData');
    legacyDbManager = new dbHandlers_1.DesktopDatabaseManager(userDataDir, approvedSqlitePaths);
    unifiedDbManager = new dbManager_1.DbManager(userDataDir, approvedSqlitePaths);
    registerIpcHandlers(legacyDbManager, unifiedDbManager);
    mainWindow = createMainWindow();
    electron_1.app.on('activate', () => {
        if (electron_1.BrowserWindow.getAllWindows().length === 0) {
            mainWindow = createMainWindow();
        }
    });
});
electron_1.app.on('before-quit', () => {
    if (legacyDbManager) {
        void legacyDbManager.closeAll();
    }
    if (unifiedDbManager) {
        void unifiedDbManager.closeAll();
    }
});
electron_1.app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        electron_1.app.quit();
    }
});
