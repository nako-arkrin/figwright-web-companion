import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { CompanionService } from '../service.mjs';

const [node, entry] = process.argv.slice(2);
if (!node || !entry) throw Error('Usage: node packaged-smoke.mjs <packaged executable> <packaged entry>');
const dir = await mkdtemp(join(tmpdir(),'figwright-packaged-test-'));
const listener = createServer();
await new Promise((resolve, reject) => listener.once('error',reject).listen(0,'127.0.0.1',resolve));
const port = listener.address().port;
await new Promise(resolve=>listener.close(resolve));
const tokenFile = join(dir,'pairing-key');
const service = new CompanionService({entry,node,port,tokenFile,electronRuntime:true});
let child, lines;
try {
  assert.equal((await service.start()).state,'running');
  const env = {...process.env, ELECTRON_RUN_AS_NODE:'1', FIGWRIGHT_COMPANION_ROLE:'client',
    FIGWRIGHT_WEB_MVP:'0', FIGWRIGHT_WEB_TOKEN_FILE:tokenFile, FIGWRIGHT_PORT:String(port)};
  delete env.FIGWRIGHT_WEB_PAIRING_TOKEN; delete env.FIGWRIGHT_ALLOW_ANY_ORIGIN;
  child = spawn(node,[entry],{env,stdio:['pipe','pipe','pipe'],windowsHide:true});
  child.stderr.on('data', x=>process.stderr.write(x));
  const pending = new Map();
  let id=0;
  lines=createInterface({input:child.stdout});
  lines.on('line',line=>{
    const msg=JSON.parse(line);
    pending.get(msg.id)?.(msg);
  });
  const call=(method,params={})=>{
    const n=++id;
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('Timed out: '+method)),15000);
      pending.set(n,m=>{clearTimeout(timer);pending.delete(n);resolve(m);});
      child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:n,method,params})+'\n');
    });
  };
  assert.ok((await call('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'packaged-smoke',version:'1'}})).result);
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'notifications/initialized'})+'\n');
  const tools=(await call('tools/list')).result.tools;
  assert.equal(tools.length,147);
  assert.equal((await call('prompts/list')).result.prompts.length,2);
  // Confirm the package's N-API parser and project scanning load from the bundled runtime.
  const report=await call('tools/call',{name:'analyze_project',arguments:{rootDir:dir}});
  assert.ok(report.result && !report.result.isError,JSON.stringify(report));
  await service.stop();
  await delay(500);
  assert.equal(child.exitCode,null);
  await assert.rejects(fetch('http://127.0.0.1:'+port+'/ping',{signal:AbortSignal.timeout(1000)}));
  console.log('Packaged runtime verified: 147 tools, 2 prompts, local scan, exclusive service shutdown.');
} finally {
  await service.stop();
  if(child && child.exitCode===null){child.stdin.end(); await Promise.race([new Promise(r=>child.once('exit',r)),delay(1800)]); if(child.exitCode===null)child.kill();}
  lines?.close();
  await rm(dir,{recursive:true,force:true});
}
