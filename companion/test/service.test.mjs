import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { CompanionService, ensurePairingFile, installMvpSkill, installFullSkills, codexConfig } from '../service.mjs';

const entry = fileURLToPath(new URL('../../packages/mcp/dist/index.mjs', import.meta.url));
const skillFile = fileURLToPath(new URL('../skills/figwright-web-mvp/SKILL.md', import.meta.url));
async function temp(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'figwright-mvp-test-'));
  try { await fn(dir); } finally { await rm(dir, { recursive: true, force: true }); }
}
async function freePort() {
  const srv = createServer();
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  await new Promise(resolve => srv.close(resolve));
  return port;
}

test('pairing token is generated once, private and stable', async () => temp(async dir => {
  const path = join(dir, 'pair');
  const a = await ensurePairingFile(path), b = await ensurePairingFile(path);
  assert.match(a, /^[a-f0-9]{64}$/);
  assert.equal(a, b);
  if (process.platform !== 'win32') assert.equal((await stat(path)).mode & 0o777, 0o600);
}));
test('skill install is opt-in, unique and non-overwriting', async () => temp(async home => {
  const first = await installMvpSkill({ home, skillFile });
  assert.equal(first.status, 'installed');
  const content = await readFile(join(first.path, 'SKILL.md'), 'utf8');
  assert.match(content, /figwright-web-mvp/);
  assert.equal((await installMvpSkill({ home, skillFile })).status, 'exists');
  assert.equal(await readFile(join(first.path, 'SKILL.md'), 'utf8'), content);
}));
test('config includes path, follower-only role and prompt policy, no pairing secret', () => {
  const text = codexConfig({ entry: '/a b/index.mjs', tokenFile: '/private/token' });
  assert.match(text, /FIGWRIGHT_COMPANION_ROLE = "client"/);
  assert.match(text, /default_tools_approval_mode = "prompt"/);
  assert.match(text, /\/private\/token/);
  assert.doesNotMatch(text, /FIGWRIGHT_WEB_PAIRING_TOKEN/);
});
test('real service start/stop and Codex follower cannot take over after quit', { timeout: 20000 }, async () => temp(async dir => {
  const port = await freePort(), tokenFile = join(dir, 'pair');
  const service = new CompanionService({ entry, tokenFile, port, mvp: true });
  const x = await service.start();
  assert.equal(x.state, 'running');
  const token = await service.pairingCode();
  assert.equal((await fetch(`http://127.0.0.1:${port}/ping`)).status, 403);
  const env = { ...process.env, FIGWRIGHT_PORT: String(port), FIGWRIGHT_WEB_TOKEN_FILE: tokenFile, FIGWRIGHT_WEB_MVP: '1', FIGWRIGHT_COMPANION_ROLE: 'client' };
  delete env.FIGWRIGHT_WEB_PAIRING_TOKEN;
  delete env.FIGWRIGHT_ALLOW_ANY_ORIGIN;
  const child = spawn(process.execPath, [entry], { env, stdio: ['pipe','pipe','pipe'] });
  const reader = createInterface({ input: child.stdout });
  const waiting = new Map();
  let id = 0;
  reader.on('line', line => { const msg = JSON.parse(line), resolve = waiting.get(msg.id); if (resolve) { waiting.delete(msg.id); resolve(msg); } });
  const call = (method, params = {}) => {
    const n = ++id;
    const result = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Timed out: ' + method)), 6000);
      timer.unref();
      waiting.set(n, x => { clearTimeout(timer); resolve(x); });
    });
    child.stdin.write(JSON.stringify({ jsonrpc:'2.0', id:n, method, params }) + '\n');
    return result;
  };
  try {
    assert.ok((await call('initialize', { protocolVersion:'2025-11-25', capabilities:{}, clientInfo:{name:'mvp-test',version:'0'} })).result);
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
    const tools = (await call('tools/list')).result.tools.map(t => t.name).sort();
    assert.deepEqual(tools, ['create_frame','get_design_context','get_selection','list_files','ping','use_file'].sort());
    await service.stop();
    assert.equal((await service.status()).state, 'stopped');
    await delay(1400);
    await assert.rejects(fetch(`http://127.0.0.1:${port}/ping`, { headers:{ 'x-figwright-pairing':token },signal:AbortSignal.timeout(1000) }));
    assert.equal(child.exitCode, null); // Codex process still lives, yet does not recreate the service.
  } finally {
    await service.stop();
    const exited = new Promise(resolve => child.once('exit', resolve));
    child.stdin.end();
    await Promise.race([exited, delay(1500)]);
    if (child.exitCode === null) child.kill();
    reader.close();
  }
}));


test('full skills copy every reference, preserve existing trees, opt-in', async () => temp(async home => {
  const skillsDir = fileURLToPath(new URL('../skills', import.meta.url));
  const first = await installFullSkills({ home, skillsDir });
  assert.deepEqual(first.map(x => x.status), ['installed', 'installed']);
  assert.match(await readFile(join(first[0].path, 'SKILL.md'), 'utf8'), /verified exact|exact target/);
  assert.ok((await readFile(join(first[0].path, 'references', 'write-rules.md'), 'utf8')).length > 100);
  assert.ok((await readFile(join(first[1].path, 'references', 'grounding.md'), 'utf8')).length > 100);
  assert.deepEqual((await installFullSkills({ home, skillsDir })).map(x => x.status), ['exists', 'exists']);
}));

test('full Codex configuration enables all tools and uses bundled runtime', () => {
  const text = codexConfig({ entry: 'C:/Figwright/runtime/index.mjs', node: 'C:/Figwright/Figwright.exe',
    tokenFile: 'C:/Private/pairing-key', electronRuntime: true });
  assert.match(text, /FIGWRIGHT_WEB_MVP = "0"/);
  assert.match(text, /ELECTRON_RUN_AS_NODE = "1"/);
  assert.doesNotMatch(text, /enabled_tools/);
});
