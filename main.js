/* FollowMate Electron main process. */
'use strict';

const { app, BrowserWindow, ipcMain, dialog, Notification, Tray, Menu, shell, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const core = require('./core');
const { createDataStore } = require('./storage');
const { scheduleDaily } = require('./scheduler');
const { createTelemetry } = require('./telemetry');

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const BACKUP_COUNT = 10;
// 匿名使用统计端点。默认留空即完全不上报；设置后仍需用户在托盘菜单勾选开启。
const METRICS_ENDPOINT = process.env.FOLLOWMATE_METRICS_ENDPOINT || '';
let mainWindow;
let tray;
let dataStore;
let telemetry;
let stopDailyScheduler;
let isQuitting = false;

function configureStore() {
  const userData = app.getPath('userData');
  dataStore = createDataStore({ dataFile: path.join(userData, 'customers.json'), backupDir: path.join(userData, 'backups'), maxBackups: BACKUP_COUNT });
  telemetry = createTelemetry({ settingsFile: path.join(userData, 'telemetry.json'), endpoint: METRICS_ENDPOINT });
}

function lockDownSession() {
  // The app is fully local and never needs device or media permissions.
  // Deny every permission request/check so a compromised or unexpected
  // renderer cannot silently gain camera, microphone, clipboard, etc.
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  // Block any attempt to download files through the hidden session.
  ses.on('will-download', event => event.preventDefault());
}

function isAllowedExternalUrl(url) {
  try { return ['https:', 'http:'].includes(new URL(url).protocol); } catch (_) { return false; }
}

function showWindow() {
  if (!mainWindow) createWindow();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200, height: 780, minWidth: 900, minHeight: 600, title: 'FollowMate',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url === pathToFileURL(path.join(__dirname, 'index.html')).toString()) return;
    event.preventDefault();
    if (isAllowedExternalUrl(url)) void shell.openExternal(url);
  });
  mainWindow.on('close', event => {
    if (!isQuitting) { event.preventDefault(); mainWindow.hide(); }
  });
  mainWindow.on('closed', () => { mainWindow = undefined; });
}

function openBackups() {
  if (!dataStore) return Promise.resolve('');
  fs.mkdirSync(dataStore.backupDir, { recursive: true });
  return shell.openPath(dataStore.backupDir);
}

function notifySummary() {
  if (!dataStore) return;
  const summary = core.summarizeDue(dataStore.load());
  const total = summary.overdue + summary.due;
  if (total && Notification.isSupported()) {
    const parts = [];
    if (summary.overdue) parts.push(`${summary.overdue} 个已逾期`);
    if (summary.due) parts.push(`${summary.due} 个今天到期`);
    new Notification({ title: 'FollowMate · 今日跟进提醒', body: `你有 ${total} 个客户需要跟进(${parts.join('、')})。别让订单溜走!` }).show();
  }
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('daily-check');
}

function buildTray() {
  tray = new Tray(path.join(__dirname, 'build', 'icon.png'));
  tray.setToolTip('FollowMate · 外贸客户跟进助手');
  tray.on('click', showWindow);
  refreshTrayMenu();
}

function refreshTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: '打开 FollowMate', click: showWindow },
    { label: '打开备份目录', click: () => { void openBackups(); } },
    { type: 'separator' },
    {
      label: '发送匿名使用统计',
      type: 'checkbox',
      checked: telemetry ? telemetry.isEnabled() : false,
      click: menuItem => {
        if (!telemetry) return;
        const enabled = telemetry.setEnabled(menuItem.checked);
        refreshTrayMenu();
        if (enabled) void telemetry.reportLaunch();
      },
    },
    { type: 'separator' },
    { label: '退出 FollowMate', click: () => { isQuitting = true; app.quit(); } },
  ]);
  tray.setContextMenu(menu);
}

app.whenReady().then(() => {
  lockDownSession();
  configureStore();
  createWindow();
  buildTray();
  stopDailyScheduler = scheduleDaily({ time: '09:00', callback: notifySummary });
  setTimeout(notifySummary, 3000).unref?.();
  if (telemetry) void telemetry.reportLaunch(); // no-op unless user opted in
  app.on('activate', showWindow);
});

app.on('before-quit', () => { isQuitting = true; if (stopDailyScheduler) stopDailyScheduler(); });
app.on('window-all-closed', () => { /* Keep the tray resident until the user explicitly quits. */ });

ipcMain.handle('data:load', () => dataStore ? dataStore.load() : []);
ipcMain.handle('data:save', (_event, customers) => {
  try { return dataStore.save(customers); }
  catch (error) { console.error('保存数据失败:', error); return { ok: false, error: error.message }; }
});
ipcMain.handle('export:json', async (_event, customers) => {
  const result = await dialog.showSaveDialog(mainWindow, { title: '备份客户数据', defaultPath: `followmate-backup-${new Date().toISOString().slice(0, 10)}.json`, filters: [{ name: 'JSON 备份', extensions: ['json'] }] });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  try { const validation = core.validateCustomers(customers); if (!validation.valid) throw new Error(validation.errors.join('；')); fs.writeFileSync(result.filePath, `${JSON.stringify(customers, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 }); return { ok: true, filePath: result.filePath }; }
  catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle('export:csv', async (_event, csvText) => {
  const result = await dialog.showSaveDialog(mainWindow, { title: '导出为 CSV', defaultPath: `followmate-customers-${new Date().toISOString().slice(0, 10)}.csv`, filters: [{ name: 'CSV 表格', extensions: ['csv'] }] });
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  try { fs.writeFileSync(result.filePath, `\ufeff${String(csvText || '')}`, { encoding: 'utf8', mode: 0o600 }); return { ok: true, filePath: result.filePath }; }
  catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle('import:file', async () => {
  const result = await dialog.showOpenDialog(mainWindow, { title: '导入客户(选择 CSV 或 JSON 备份)', properties: ['openFile'], filters: [{ name: '客户数据', extensions: ['csv', 'json'] }] });
  if (result.canceled || !result.filePaths.length) return { ok: false, canceled: true };
  const filePath = result.filePaths[0];
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size > MAX_IMPORT_BYTES) throw new Error('文件为空或超过 10 MB 限制');
    const ext = path.extname(filePath).toLowerCase();
    if (!['.csv', '.json'].includes(ext)) throw new Error('仅支持 CSV 或 JSON 文件');
    return { ok: true, content: fs.readFileSync(filePath, 'utf8'), ext };
  } catch (error) { return { ok: false, error: error.message }; }
});
ipcMain.handle('notify', (_event, payload) => {
  const title = String(payload && payload.title || 'FollowMate').slice(0, 120);
  const body = String(payload && payload.body || '').slice(0, 1000);
  if (Notification.isSupported() && body) new Notification({ title, body }).show();
  return { ok: true };
});
ipcMain.handle('backups:open', () => openBackups().then(error => ({ ok: !error, error })));
