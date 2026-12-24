import { packager } from '@electron/packager';
import { cp, mkdir, mkdtemp, readFile, writeFile, rm, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '..');
const [platform = process.platform, arch = process.arch, out = join(root, 'release-artifacts')] = process.argv.slice(2);
if (!['darwin','win32','linux'].includes(platform) || !['arm64','x64'].includes(arch))
  throw Error('Usage: npm run package -- darwin|win32|linux arm64|x64 [output dir]');
if (platform === 'darwin' && process.platform !== 'darwin' && process.env.FIGWRIGHT_ALLOW_UNSIGNED_MAC_BUILD !== '1')
  throw Error('Build on macOS to sign the bundle. An unsigned cross-build is for inspection only.');
if (!process.env.npm_execpath) throw Error('Run this via npm run package');
const target = resolve(out);
await mkdir(target, { recursive: true });
const stage = await mkdtemp(join(tmpdir(), 'figwright-pack-'));
const run = (cmd, args, options = {}) => {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...options });
  if (r.error || r.status !== 0) throw r.error ?? Error(cmd + ' exited ' + r.status);
};
try {
  const appDir = join(stage,'app'), runtime = join(stage, 'runtime'), plugin = join(stage,'figma-plugin');
  for (const d of [appDir,runtime,plugin]) await mkdir(d);
  const meta = JSON.parse(await readFile(join(here,'package.json'),'utf8'));
  await writeFile(join(appDir,'package.json'), JSON.stringify({
    name: meta.name, productName: meta.productName, version: meta.version,
    description: 'Local paired bridge between Figma and Codex', author: 'Figwright Web Companion contributors (upstream: Roya)', main: 'main.mjs', type: 'module', license: 'MIT'
  }, null, 2));
  for (const file of ['main.mjs','service.mjs','tray.png']) await cp(join(here,file),join(appDir,file));
  for (const name of ['figwright-web-build','figwright-web-codegen'])
    await cp(join(here,'skills',name),join(appDir,'skills',name),{recursive:true});
  await cp(join(root,'LICENSE'),join(appDir,'LICENSE'));
  for (const name of ['package.json','package-lock.json']) await cp(join(here,'runtime',name),join(runtime,name));
  await cp(join(root,'packages','mcp','dist','index.mjs'),join(runtime,'index.mjs'));
  // Native parser is N-API; install optional native binding for target without executing install scripts.
  run(process.execPath, [process.env.npm_execpath, 'ci', '--prefix', runtime, '--omit=dev', '--ignore-scripts',
    '--os='+platform,'--cpu='+arch, ...(platform === 'linux' ? ['--libc=glibc'] : [])]);
  const binding = platform === 'win32' ? 'binding-win32-'+arch+'-msvc'
    : platform === 'darwin' ? 'binding-darwin-'+arch : 'binding-linux-'+arch+'-gnu';
  await access(join(runtime,'node_modules','@oxc-parser',binding));
  // When staging for the local architecture, prove the exact runtime loads its native parser.
  if (process.platform === platform && process.arch === arch)
    run(process.execPath,['--input-type=module','-e',
      'import { parseSync } from "oxc-parser"; const r=parseSync("example.ts","const x: number = 1"); if(r.errors.length)process.exit(1)'],{cwd:runtime});
  const pdir = join(root,'packages','plugin');
  await cp(join(pdir,'manifest.json'),join(plugin,'manifest.json'));
  await cp(join(pdir,'manifest.figjam.json'),join(plugin,'manifest.figjam.json'));
  await cp(join(pdir,'dist'),join(plugin,'dist'),{recursive:true});
  await cp(join(root,'LICENSE'),join(plugin,'LICENSE'));
  const results = await packager({
    dir: appDir, out: target, name: 'Figwright Web Companion', executableName:'Figwright',
    appBundleId: 'local.figwright.webcompanion', appVersion: meta.version, buildVersion: meta.version,
    electronVersion: meta.devDependencies.electron, platform, arch, asar: false, prune: false,
    overwrite: false, extraResource: [runtime,plugin],
    ...(process.env.electron_config_cache ? {download:{cacheRoot:process.env.electron_config_cache}} : {}),
    ...(platform === 'darwin' ? {extendInfo: {LSUIElement: true}} : {}),
    ...(platform === 'darwin' && process.platform === 'darwin' && process.env.FIGWRIGHT_MAC_SIGN_IDENTITY ? {
      osxSign: {identity: process.env.FIGWRIGHT_MAC_SIGN_IDENTITY, hardenedRuntime:true, continueOnError:false}
    } : {})
  });
  for (const result of results) {
    console.log('Packaged:', result);
    const resources = platform === 'darwin'
      ? join(result,'Figwright Web Companion.app','Contents','Resources')
      : join(result,'resources');
    await access(join(resources,'runtime','index.mjs'));
    await access(join(resources,'runtime','node_modules','@oxc-parser',binding));
    await access(join(resources,'figma-plugin','manifest.json'));
    if (platform === 'darwin' && process.platform === 'darwin') {
      const bundle = join(result,'Figwright Web Companion.app');
      if (!process.env.FIGWRIGHT_MAC_SIGN_IDENTITY)
        run('codesign',['--force','--deep','--sign','-',bundle]);
      run('codesign',['--verify','--deep','--strict',bundle]);
    }
    if (platform === process.platform && arch === process.arch) {
      const exe=platform==='darwin'
        ? join(result,'Figwright Web Companion.app','Contents','MacOS','Figwright')
        : join(result,platform==='win32'?'Figwright.exe':'Figwright');
      const env = {...process.env,ELECTRON_RUN_AS_NODE:'1'};
      run(exe,['-p','process.versions.node'],{env});
      run(exe,['--input-type=module','-e',
        'import { parseSync } from "oxc-parser"; const r=parseSync("example.ts","const x: number = 1"); if(r.errors.length)process.exit(1)'],{env,cwd:join(resources,'runtime')});
      run(process.execPath,[join(here,'test','packaged-smoke.mjs'),exe,join(resources,'runtime','index.mjs')]);
    }
  }
} finally { await rm(stage,{recursive:true,force:true}); }
