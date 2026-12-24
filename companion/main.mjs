import { app, Menu, Tray, nativeImage, clipboard, dialog, shell } from 'electron';
import { homedir } from 'node:os';
import { access, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CompanionService, codexConfig, installFullSkills } from './service.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const packaged = app.isPackaged;
const entry = packaged
  ? join(process.resourcesPath, 'runtime', 'index.mjs')
  : join(here, '..', 'packages', 'mcp', 'dist', 'index.mjs');
const pluginManifest = packaged
  ? join(process.resourcesPath, 'figma-plugin', 'manifest.json')
  : join(here, '..', 'packages', 'plugin', 'manifest.json');
const tokenFile = join(app.getPath('userData'), 'pairing-key');
const service = new CompanionService({ entry, tokenFile, electronRuntime: true });
const skillsDir = join(here, 'skills');
let tray, interval, quitting = false, busy = false;

const icon = nativeImage.createFromPath(join(here, 'tray.png'));
if (process.platform === 'darwin') icon.setTemplateImage(true);

async function update() {
  if (!tray || tray.isDestroyed()) return;
  const s = await service.status();
  if (!tray || tray.isDestroyed() || quitting) return;
  const label = s.state === 'running' ? `Running • ${s.plugins} plugin(s)` : s.state === 'starting' ? 'Starting…' : 'Stopped';
  tray.setToolTip('Figwright Web Companion — ' + label);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: label, enabled: false },
    { type: 'separator' },
    { label: 'Start local service', enabled: !busy && s.state === 'stopped', click: () => act(() => service.start()) },
    { label: 'Stop local service', enabled: !busy && s.state !== 'stopped', click: () => act(() => service.stop()) },
    { label: 'Copy pairing code', click: () => act(async () => { clipboard.writeText(await service.pairingCode()); }) },
    { label: 'Copy Codex MCP configuration', click: () => { clipboard.writeText(codexConfig({ entry, tokenFile, node: process.execPath, electronRuntime: true })); } },
    { label: 'Install Codex Skills…', click: () => act(installSkill) },
    { label: 'Show Figma plugin files', click: () => shell.showItemInFolder(pluginManifest) },
    { label: 'Start on login', type: 'checkbox', visible: packaged && ['darwin', 'win32'].includes(process.platform),
      checked: packaged && ['darwin','win32'].includes(process.platform) && app.getLoginItemSettings().openAtLogin,
      click: item => { app.setLoginItemSettings({ openAtLogin: item.checked }); } },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]));
}
async function act(fn) {
  if (busy || quitting) return;
  busy = true; await update();
  try { await fn(); } catch (e) { await dialog.showMessageBox({ type: 'error', message: String(e.message ?? e) }); }
  finally { busy = false; await update(); }
}
async function installSkill() {
  const ok = await dialog.showMessageBox({ type: 'question', message: 'Install both bundled Figwright Skills for your local Codex?', detail: 'Installs the design-to-code and code-to-design workflows with their references in ~/.agents/skills. Existing folders are not overwritten.', buttons: ['Install', 'Cancel'], defaultId: 1, cancelId: 1 });
  if (ok.response !== 0) return;
  const result = await installFullSkills({ home: homedir(), skillsDir });
  await dialog.showMessageBox({ message: 'Figwright Skills', detail: result.map(x => x.status + ': ' + x.path).join('\n') });
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('window-all-closed', () => {});
  app.on('before-quit', event => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    clearInterval(interval);
    service.stop().finally(() => { tray?.destroy(); app.quit(); });
  });
  await app.whenReady();
  if (process.platform === 'darwin') app.dock?.hide();
  tray = new Tray(icon.resize({ width: 18, height: 18 }));
  await update();
  interval = setInterval(() => { if (!quitting) void update(); }, 1500);
  await act(() => service.start());
  const firstRun = join(app.getPath('userData'), 'full-skill-install-choice');
  try { await access(firstRun); } catch {
    await act(installSkill);
    await writeFile(firstRun, 'shown\n', { mode: 0o600 }).catch(() => {});
  }
}
