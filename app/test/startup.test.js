import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {copyFileSync,mkdtempSync,mkdirSync,existsSync,unlinkSync,rmdirSync} from 'node:fs';
import {once} from 'node:events';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createInterface} from 'node:readline';

// Use only the files required for the service, no .env, existing database or node_modules.
test('E01 clean startup: application entrypoint without API key or installed packages',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'lumi-start-'));
  const files=['package.json','.env.example','schema.sql','server.js','store.js','validation.js','studio.js','agent.js',
    'ledger.js','reports.js','demo.js','policy.js','tools.js','version.js','preview.js',
    ...['index.html','lumi.css','views.js','app.js','p1.webp','p2.webp','p3.webp'].map(f=>'public/'+f)];
  mkdirSync(join(dir,'public'));
  let proc;
  try {
    for(const file of files) copyFileSync(new URL('../'+file,import.meta.url),join(dir,file));
    proc=spawn(process.execPath,['--env-file-if-exists=.env','server.js'],{
      cwd:dir,windowsHide:true,env:{PORT:'0',SystemRoot:process.env.SystemRoot??''},stdio:['ignore','pipe','pipe']
    });
    const lines=createInterface({input:proc.stdout});
    const [line]=await Promise.race([once(lines,'line',{signal:AbortSignal.timeout(8000)}),
      once(proc,'exit').then(()=>{throw Error('Startup failed');})]);
    const base=line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    assert.ok(base);
    const health=await fetch(base+'/health');
    assert.equal(health.status,200);assert.deepEqual(await health.json(),{ok:true,modelConfigured:false});
    assert.equal((await (await fetch(base+'/api/session')).json()).signed_in,false);
    const page=await fetch(base+'/',{headers:{Accept:'text/html'}});
    assert.match(await page.text(),/src="\/app.js"/);
    for(const file of files.filter(f=>f.startsWith('public/')&&!f.endsWith('.html'))){
      const asset=await fetch(base+'/'+file.slice(7));
      assert.equal(asset.status,200);assert.ok((await asset.arrayBuffer()).byteLength>0);
    }
    assert.ok(existsSync(join(dir,'lumi.sqlite')));
  } finally {
    if(proc?.pid && proc.exitCode===null && proc.signalCode===null) {
      const stopped=once(proc,'exit');proc.kill();await stopped;
    }
    for(const file of [...files,'lumi.sqlite','lumi.sqlite-wal','lumi.sqlite-shm']) {
      const path=join(dir,file);if(existsSync(path)) unlinkSync(path);
    }
    rmdirSync(join(dir,'public'));
    rmdirSync(dir);
  }
});
