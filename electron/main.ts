import fs from 'node:fs/promises';
import path from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { DesktopRuntimeInfo, SaveFileDialogResult } from '../src/types/electron';
import { DesktopDatabaseManager } from './dbHandlers';
import { isAllowedSenderUrl } from './security';

let mainWindow: BrowserWindow | null = null;
const approvedSqlitePaths = new Set<string>();
let dbManager: DesktopDatabaseManager | null = null;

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

function registerIpcHandlers(manager: DesktopDatabaseManager): void {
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
    return manager.testConnection(profile);
  });

  ipcMain.handle('db:execute-query', async (event, request: unknown) => {
    assertTrustedSender(event);
    return manager.executeQuery(request);
  });

  ipcMain.handle('db:list-tables', async (event, profile: unknown) => {
    assertTrustedSender(event);
    return manager.listTables(profile);
  });

  ipcMain.handle('db:disconnect', async (event, profileId: unknown) => {
    assertTrustedSender(event);
    if (typeof profileId !== 'string' || !profileId.trim()) {
      return { ok: false };
    }
    return manager.disconnect(profileId.trim());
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
}

app.whenReady().then(() => {
  dbManager = new DesktopDatabaseManager(app.getPath('userData'), approvedSqlitePaths);
  registerIpcHandlers(dbManager);
  mainWindow = createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  if (dbManager) {
    void dbManager.closeAll();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
