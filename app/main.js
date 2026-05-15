const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path  = require('path');
const fs    = require('fs');
const https = require('https');
const http  = require('http');
const { pathToFileURL } = require('url');
const Store = require('electron-store');
const Jimp  = require('jimp');
const jsQR  = require('jsqr');

const store = new Store();

const DEFAULT_SETTINGS = {
  trelloKey:   'fde2742ccb667dbf0d533e110c341009',
  trelloToken: 'ATTA1a30c6389ef825a0500fce959f25a4686ce24782c00adeb449367b332392e06cAE5E0B05',
  serverUrl:   '',
  serverKey:   '',
};

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 860,
    minWidth: 960, minHeight: 640,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    backgroundColor: '#0c0c0e',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    show: false,
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

// Settings
ipcMain.handle('get-settings', () => store.get('settings', DEFAULT_SETTINGS));
ipcMain.handle('save-settings', (_, s) => { store.set('settings', s); return true; });

// File dialogs
ipcMain.handle('pick-qr-files', async () => {
  const { filePaths, canceled } = await dialog.showOpenDialog({
    title: 'Select QR Code Images',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Images', extensions: ['png','jpg','jpeg','webp'] }],
  });
  if (canceled || !filePaths.length) return [];
  return filePaths.map(fp => ({ path: fp, name: path.basename(fp), fileUrl: pathToFileURL(fp).href }));
});

ipcMain.handle('pick-logo', async () => {
  const { filePaths, canceled } = await dialog.showOpenDialog({
    title: 'Select Client Logo',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png','jpg','jpeg','webp'] }],
  });
  if (canceled || !filePaths.length) return null;
  const fp = filePaths[0];
  return { path: fp, name: path.basename(fp), fileUrl: pathToFileURL(fp).href };
});

ipcMain.handle('save-qr', async (_, { defaultName, base64 }) => {
  const { filePath, canceled } = await dialog.showSaveDialog({
    title: 'Save QR Code', defaultPath: defaultName || 'qr-code.png',
    filters: [{ name: 'PNG Image', extensions: ['png'] }],
  });
  if (canceled || !filePath) return null;
  fs.writeFileSync(filePath, Buffer.from(base64.replace(/^data:image\/\w+;base64,/, ''), 'base64'));
  return filePath;
});

ipcMain.handle('read-file', (_, filePath) => fs.readFileSync(filePath));

// QR decode via Jimp + jsQR (Node.js, no CORS)
ipcMain.handle('decode-qr', async (_, filePath) => {
  try {
    const image = await Jimp.read(filePath);
    const maxDim = Math.max(image.getWidth(), image.getHeight());
    if (maxDim < 800) image.scale(Math.ceil(800 / maxDim));
    const { data, width, height } = image.bitmap;
    const result = jsQR(new Uint8ClampedArray(data), width, height, { inversionAttempts: 'dontInvert' });
    return result ? result.data : null;
  } catch (e) { console.error('[decode-qr]', e.message); return null; }
});

// URL resolution (Node.js https, no CORS)
const SHORT_DOMAINS = ['bit.ly','t.co','tinyurl.com','ow.ly','short.io','rb.gy','is.gd','buff.ly'];
ipcMain.handle('resolve-url', (_, url) => new Promise(resolve => {
  let host;
  try { host = new URL(url).hostname.replace('www.',''); } catch { return resolve(url); }
  if (!SHORT_DOMAINS.some(s => host === s)) return resolve(url);
  const lib = url.startsWith('https') ? https : http;
  const req = lib.request(url, { method: 'HEAD', timeout: 6000 }, res => {
    const loc = res.headers.location;
    resolve(loc ? (loc.startsWith('http') ? loc : new URL(loc, url).href) : url);
  });
  req.on('error', () => resolve(url));
  req.on('timeout', () => { req.destroy(); resolve(url); });
  req.end();
}));

ipcMain.handle('open-external', (_, url) => shell.openExternal(url));
