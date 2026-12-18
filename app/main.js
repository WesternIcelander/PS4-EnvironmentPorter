'use strict';
// EnvironmentPorter's desktop app: one window (app/ui), the work in a worker thread (app/lib/worker.js) so the window
// stays responsive while environments convert and upload.
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path'); const fs = require('fs');
const { Worker } = require('worker_threads');
const pcinstall = require('./lib/pcinstall');
const { Ftp } = require('./lib/ftp');
const { ENVIRONMENTS } = require('./lib/port');

let win = null; let worker = null;

// The plugin shipped with the app (packaged: resources/), or the build output when run from the repo.
const pluginPath = () => [path.join(process.resourcesPath || '', 'environmentporter.prx'), path.join(__dirname, '..', 'bin', 'environmentporter.prx')].find(p => fs.existsSync(p)) || null;

// Remembered between runs: the game folder, the PS4's address, the output folder.
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
const loadSettings = () => { try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; } };
const saveSettings = s => { fs.mkdirSync(path.dirname(settingsFile()), { recursive: true }); fs.writeFileSync(settingsFile(), JSON.stringify({ ...loadSettings(), ...s }, null, 2)); };

function createWindow() {
  win = new BrowserWindow({
    width: 760, height: 860, minWidth: 600, minHeight: 600, title: 'EnvironmentPorter', backgroundColor: '#14161c',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  // Links open in the user's browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  // Testing aid: EP_SHOT=<file.png> saves a picture of the window once it has settled, then quits.
  if (process.env.EP_SHOT) win.webContents.once('did-finish-load', () => setTimeout(async () => {
    if (process.env.EP_SHOT_JS) await win.webContents.executeJavaScript(process.env.EP_SHOT_JS);
    await new Promise(r => setTimeout(r, +(process.env.EP_SHOT_WAIT || 0)));
    fs.writeFileSync(process.env.EP_SHOT, (await win.webContents.capturePage()).toPNG()); app.quit();
  }, 1500));
}

ipcMain.handle('init', () => {
  const s = loadSettings();
  const found = pcinstall.findInstalls();
  // EP_GAME (testing aid, like EP_SHOT): use this game folder.
  const folder = process.env.EP_GAME || (s.folder && fs.existsSync(s.folder) ? s.folder : found[0] || null);
  return { environments: ENVIRONMENTS, settings: s, game: folder ? pcinstall.check(folder) : null, found, plugin: !!pluginPath(), version: app.getVersion() };
});

ipcMain.handle('choose-game-folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose your Beat Saber folder (the one with Beat Saber.exe)', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  let dir = r.filePaths[0];
  // Picking a folder inside the game, or Beat Saber.exe's parent's parent, still finds it.
  for (let d = dir, i = 0; i < 4; i++, d = path.dirname(d)) if (fs.existsSync(path.join(d, 'Beat Saber_Data'))) { dir = d; break; }
  const c = pcinstall.check(dir);
  if (c.ok) saveSettings({ folder: dir });
  return c;
});

ipcMain.handle('choose-output-folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Choose where to save the converted environments', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  saveSettings({ output: r.filePaths[0] });
  return r.filePaths[0];
});

ipcMain.handle('test-ps4', async (_e, host) => {
  try {
    const f = await Ftp.connect(host, 2121, 5000);
    const ini = await f.get('/data/GoldHEN/plugins.ini').catch(() => null);
    await f.close();
    saveSettings({ host });
    return { ok: true, message: `Connected to the PS4 at ${host}.` + (ini === null ? ' (GoldHEN\'s plugins.ini isn\'t there yet: it will be created.)' : '') };
  } catch (e) { return { ok: false, message: e.message }; }
});

ipcMain.handle('start', (_e, job) => {
  if (worker) return { ok: false, message: 'Already running.' };
  if (job.target.type === 'ps4') saveSettings({ host: job.target.host });
  if (job.installPlugin) { job.plugin = pluginPath(); if (!job.plugin) return { ok: false, message: 'The plugin file is missing from this copy of EnvironmentPorter.' }; }
  delete job.installPlugin;
  worker = new Worker(path.join(__dirname, 'lib', 'worker.js'), { workerData: job, resourceLimits: { maxOldGenerationSizeMb: 4096 } });
  const send = m => { if (win && !win.isDestroyed()) win.webContents.send('event', m); };
  worker.on('message', send);
  worker.on('error', e => { send({ type: 'failed', message: e.message }); });
  worker.on('exit', () => { worker = null; });
  return { ok: true };
});

ipcMain.handle('open-folder', (_e, dir) => shell.openPath(dir));

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (worker) worker.terminate(); app.quit(); });
