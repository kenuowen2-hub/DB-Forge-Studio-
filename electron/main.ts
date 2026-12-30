import fs from 'node:fs/promises';
import path from 'node:path';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  safeStorage,
  type IpcMainInvokeEvent,
} from 'electron';
import type {
  DesktopRuntimeInfo,
  SaveFileDialogResult,
  SecretsGetResult,
  SecretsSaveResult,
} from '../src/types/electron';
import { DesktopDatabaseManager } from './dbHandlers';
import { DbManager } from './dbManager';
import { isAllowedSenderUrl } from './security';

let mainWindow: BrowserWindow | null = null;
const approvedSqlitePaths = new Set<string>();
let legacyDbManager: DesktopDatabaseManager | null = null;
let unifiedDbManager: DbManager | null = null;

const FORBIDDEN_SECRET_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isValidSecretKey(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 128 && !FORBIDDEN_SECRET_KEYS.has(trimmed);
}

function getSecretsFilePath(): string {
  return path.join(app.getPath('userData'), 'secrets.enc.json');
}

async function readSecretsMap(): Promise<Record<string, string>> {
  const map: Record<string, string> = Object.create(null);
  try {
    const raw = await fs.readFile(getSecretsFilePath(), 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (isValidSecretKey(k) && typeof v === 'string') {
          map[k] = v;
        }
      }
    }
  } catch {
    // Missing or unreadable file starts empty
  }
  return map;
}

async function writeSecretsMap(map: Record<string, string>): Promise<void> {
  await fs.mkdir(path.dirname(getSecretsFilePath()), { recursive: true });
  await fs.writeFile(getSecretsFilePath(), JSON.stringify(map), { encoding: 'utf8', mode: 0o600 });
}

function resolveDevUrl(): string | undefined {
  const candidate = process.env.ELECTRON_DEV_URL?.trim();
  if (!candidate) return undefined;
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

const DEV_URL = resolveDevUrl();

function assertTrustedSender(event: IpcMainInvokeEvent): void {
  const senderUrl = event.senderFrame?.url || '';
  if (!isAllowedSenderUrl(senderUrl, DEV_URL)) {
    throw new Error('Unauthorized IPC caller origin.');
  }
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0B0E14',
    title: 'DBForge Studio',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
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
    if (!isAllowedSenderUrl(targetUrl, DEV_URL)) {
      event.preventDefault();
    }
  });

  if (DEV_URL) {
    void win.loadURL(DEV_URL);
  } else {
    void win.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
  }

  win.on('closed', () => {
    mainWindow = null;
  });

  return win;
}

function registerIpcHandlers(
  manager: DesktopDatabaseManager,
  dbMgr: DbManager
): void {
  ipcMain.handle('db:get-runtime-info', (event): DesktopRuntimeInfo => {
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

  ipcMain.handle('db:test-connection', async (event, profile: unknown) => {
    assertTrustedSender(event);
    return dbMgr.testConnection(profile);
  });

  ipcMain.handle('db:connect', async (event, profileId: unknown, profile: unknown) => {
    assertTrustedSender(event);
    return dbMgr.connect(profileId, profile);
  });

  ipcMain.handle('db:execute-query', async (event, request: unknown) => {
    assertTrustedSender(event);
    return manager.executeQuery(request);
  });

  ipcMain.handle(
    'db:execute-by-id',
    async (event, profileId: unknown, sql: unknown, params?: unknown) => {
      assertTrustedSender(event);
      return dbMgr.executeQuery(profileId, sql, params);
    }
  );

  ipcMain.handle('db:list-tables', async (event, profile: unknown) => {
    assertTrustedSender(event);
    return manager.listTables(profile);
  });

  ipcMain.handle('db:introspect-schema', async (event, profileId: unknown) => {
    assertTrustedSender(event);
    return dbMgr.introspectSchema(profileId);
  });

  ipcMain.handle(
    'db:apply-migration',
    async (event, profileId: unknown, statements: unknown) => {
      assertTrustedSender(event);
      return dbMgr.applyMigrationSql(profileId, statements);
    }
  );

  ipcMain.handle('db:disconnect', async (event, profileId: unknown) => {
    assertTrustedSender(event);
    if (typeof profileId !== 'string' || !profileId.trim()) {
      return { ok: false };
    }
    const cleanId = profileId.trim();
    await manager.disconnect(cleanId);
    await dbMgr.disconnect(cleanId);
    return { ok: true };
  });

  ipcMain.handle('db:pick-sqlite-file', async (event): Promise<string | null> => {
    assertTrustedSender(event);
    const parent = BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
    const dialogOptions: Electron.OpenDialogOptions = {
      title: 'Select SQLite Database File',
      properties: ['openFile'],
      filters: [
        { name: 'SQLite Database', extensions: ['db', 'sqlite', 'sqlite3', 's3db', 'db3'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    };
    const result = parent
      ? await dialog.showOpenDialog(parent, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const resolved = path.resolve(result.filePaths[0]);
    approvedSqlitePaths.add(resolved);
    return resolved;
  });

  ipcMain.handle(
    'app:save-file',
    async (event, payload: unknown): Promise<SaveFileDialogResult> => {
      assertTrustedSender(event);
      if (
        typeof payload !== 'object' ||
        payload === null ||
        typeof (payload as { defaultName?: unknown }).defaultName !== 'string' ||
        typeof (payload as { content?: unknown }).content !== 'string'
      ) {
        return { ok: false, error: 'Invalid save payload.' };
      }

      const rawName = path.basename((payload as { defaultName: string }).defaultName);
      const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'export.json';
      const content = (payload as { content: string }).content;

      const parent = BrowserWindow.fromWebContents(event.sender) ?? mainWindow;
      const saveOptions: Electron.SaveDialogOptions = {
        title: 'Save File',
        defaultPath: path.join(app.getPath('documents'), safeName),
      };
      const result = parent
        ? await dialog.showSaveDialog(parent, saveOptions)
        : await dialog.showSaveDialog(saveOptions);

      if (result.canceled || !result.filePath) {
        return { ok: false, canceled: true };
      }

      await fs.writeFile(result.filePath, content, 'utf8');
      return { ok: true, filePath: result.filePath };
    }
  );

  ipcMain.handle(
    'secrets:save-password',
    async (event, profileId: unknown, password: unknown): Promise<SecretsSaveResult> => {
      assertTrustedSender(event);
      if (!isValidSecretKey(profileId)) {
        return { ok: false, error: 'Invalid profile ID for secret storage.' };
      }
      if (typeof password !== 'string' || password.length > 1024) {
        return { ok: false, error: 'Invalid password payload.' };
      }
      if (!safeStorage.isEncryptionAvailable()) {
        return { ok: false, error: 'OS credential encryption is unavailable.' };
      }
      try {
        const secrets = await readSecretsMap();
        const key = profileId.trim();
        if (password.length === 0) {
          delete secrets[key];
        } else {
          const encrypted = safeStorage.encryptString(password);
          secrets[key] = encrypted.toString('base64');
        }
        await writeSecretsMap(secrets);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Failed to encrypt and save credential.' };
      }
    }
  );

  ipcMain.handle(
    'secrets:get-password',
    async (event, profileId: unknown): Promise<SecretsGetResult> => {
      assertTrustedSender(event);
      if (!isValidSecretKey(profileId)) {
        return { ok: false, error: 'Invalid profile ID.' };
      }
      if (!safeStorage.isEncryptionAvailable()) {
        return { ok: false, error: 'OS credential encryption is unavailable.' };
      }
      try {
        const secrets = await readSecretsMap();
        const encoded = secrets[profileId.trim()];
        if (!encoded) return { ok: true, password: null };
        const buf = Buffer.from(encoded, 'base64');
        return { ok: true, password: safeStorage.decryptString(buf) };
      } catch {
        return { ok: false, error: 'Failed to decrypt stored credential.' };
      }
    }
  );
}

app.whenReady().then(() => {
  const userDataDir = app.getPath('userData');
  legacyDbManager = new DesktopDatabaseManager(userDataDir, approvedSqlitePaths);
  unifiedDbManager = new DbManager(userDataDir, approvedSqlitePaths);
  registerIpcHandlers(legacyDbManager, unifiedDbManager);
  mainWindow = createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  if (legacyDbManager) {
    void legacyDbManager.closeAll();
  }
  if (unifiedDbManager) {
    void unifiedDbManager.closeAll();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
