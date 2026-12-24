import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile, cp, rm, lstat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function ensurePairingFile(path) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  try {
    await writeFile(path, randomBytes(32).toString('hex') + '\n', { mode: 0o600, flag: 'wx' });
  } catch (e) { if (e.code !== 'EEXIST') throw e; }
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error('Pairing path must be a regular file');
  if (process.platform !== 'win32' && (info.mode & 0o077) !== 0) throw new Error('Pairing file must be private (mode 0600)');
  const token = (await readFile(path, 'utf8')).trim();
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Invalid pairing file');
  return token;
}

export class CompanionService {
  #child = null;
  #token;
  #transition = null;
  constructor({ entry, tokenFile, port = 3055, node = process.execPath, spawnProcess = spawn, mvp = false, electronRuntime = false }) {
    Object.assign(this, { entry, tokenFile, port, node, spawnProcess, mvp, electronRuntime });
  }
  async status() {
    if (!this.#child) return { state: 'stopped', plugins: 0 };
    try {
      const r = await fetch(`http://127.0.0.1:${this.port}/ping`, {
        headers: { 'x-figwright-pairing': this.#token },
        signal: AbortSignal.timeout(1200), redirect: 'error'
      });
      const b = r.ok ? await r.json() : null;
      if (b?.pairedMode === true && b.ok === true && b.leaderPid === this.#child?.pid) return { state: 'running', plugins: Number(b.plugins) || 0 };
    } catch { /* starting or disconnected */ }
    return { state: 'starting', plugins: 0 };
  }
  async pairingCode() {
    return ensurePairingFile(this.tokenFile);
  }
  async start() {
    if (this.#transition) return this.#transition;
    if (this.#child) return this.status();
    const run = this.#start();
    this.#transition = run;
    try { return await run; } finally { if (this.#transition === run) this.#transition = null; }
  }
  async #start() {
    this.#token = await this.pairingCode();
    const env = { ...process.env };
    delete env.FIGWRIGHT_WEB_PAIRING_TOKEN;
    delete env.FIGWRIGHT_ALLOW_ANY_ORIGIN;
    delete env.ELECTRON_RUN_AS_NODE;
    if (this.electronRuntime) env.ELECTRON_RUN_AS_NODE = '1';
    Object.assign(env, {
      FIGWRIGHT_PORT: String(this.port),
      FIGWRIGHT_WEB_TOKEN_FILE: this.tokenFile,
      FIGWRIGHT_WEB_MVP: this.mvp ? '1' : '0',
      FIGWRIGHT_COMPANION_ROLE: 'service',
    });
    const child = this.spawnProcess(this.node, [this.entry], {
      env, stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true,
    });
    this.#child = child;
    let failed = false;
    child.once('error', () => { failed = true; if (this.#child === child) this.#child = null; });
    child.once('exit', () => { if (this.#child === child) this.#child = null; });
    for (let i = 0; i < 40; i++) {
      // Wait for the service this child owns; a conflicting process must not be treated as ours.
      if (failed || this.#child !== child || child.exitCode !== null) break;
      const s = await this.status();
      if (s.state === 'running' && this.#child === child && child.exitCode === null) return s;
      await delay(125);
    }
    await this.#stopChild();
    throw new Error('Local service did not start. Check whether port 3055 is occupied.');
  }
  async #stopChild() {
    const child = this.#child;
    if (!child) return;
    const exit = new Promise(resolve => {
      if (child.exitCode !== null || child.signalCode !== null) resolve();
      else { child.once('exit', resolve); child.once('error', resolve); }
    });
    child.stdin?.end();
    await Promise.race([exit, delay(1800)]);
    if (child.exitCode === null && child.signalCode === null) {
      child.kill();
      await Promise.race([exit, delay(1500)]);
    }
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await exit;
    }
    if (this.#child === child) this.#child = null;
  }
  async stop() {
    if (this.#transition) { try { await this.#transition; } catch {} }
    await this.#stopChild();
    return { state: 'stopped', plugins: 0 };
  }
}

export async function installMvpSkill({ home, skillFile }) {
  const root = join(home, '.agents', 'skills');
  const dir = join(root, 'figwright-web-mvp');
  await mkdir(root, { recursive: true });
  try {
    await mkdir(dir);
  } catch (e) { if (e.code === 'EEXIST') return { status: 'exists', path: dir }; throw e; }
  const text = await readFile(skillFile);
  await writeFile(join(dir, 'SKILL.md'), text, { flag: 'wx' });
  return { status: 'installed', path: dir };
}

// Access the original Figwright skill workflows and all their bundled references; an
// existing skill directory is never overwritten. Only an explicitly confirmed install calls this.
export async function installFullSkills({ home, skillsDir }) {
  const root = join(home, '.agents', 'skills');
  await mkdir(root, { recursive: true });
  const result = [];
  for (const name of ['figwright-web-build', 'figwright-web-codegen']) {
    const source = join(skillsDir, name);
    const dest = join(root, name);
    // Validate package before creating a directory.
    await readFile(join(source, 'SKILL.md'));
    await lstat(join(source, 'references'));
    try { await mkdir(dest); }
    catch (e) {
      if (e.code === 'EEXIST') { result.push({ status: 'exists', path: dest }); continue; }
      throw e;
    }
    try {
      await writeFile(join(dest, 'SKILL.md'), await readFile(join(source, 'SKILL.md')), { flag: 'wx' });
      await cp(join(source, 'references'), join(dest, 'references'), { recursive: true, force: false, errorOnExist: true });
      result.push({ status: 'installed', path: dest });
    } catch (e) {
      await rm(dest, { recursive: true, force: true });
      throw e;
    }
  }
  return result;
}

export function codexConfig({ entry, tokenFile, port = 3055, node = 'node', mvp = false, electronRuntime = false }) {
  // JSON string escaping for paths also produces valid TOML basic strings on Mac/Windows.
  const q = JSON.stringify;
  return `[mcp_servers.figwright_web]
command = ${q(node)}
args = [${q(entry)}]
default_tools_approval_mode = "prompt"
startup_timeout_sec = 60
${mvp ? 'enabled_tools = ["ping", "list_files", "use_file", "get_selection", "get_design_context", "create_frame"]\n' : ''}
[mcp_servers.figwright_web.env]
FIGWRIGHT_WEB_TOKEN_FILE = ${q(tokenFile)}
FIGWRIGHT_WEB_MVP = "${mvp ? '1' : '0'}"
FIGWRIGHT_COMPANION_ROLE = "client"
FIGWRIGHT_PORT = ${q(String(port))}
${electronRuntime ? 'ELECTRON_RUN_AS_NODE = "1"\n' : ''}`;
}
