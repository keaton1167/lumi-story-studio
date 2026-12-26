import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { unlinkSync } from 'node:fs';
import { ledger, setupLedger } from '../ledger.js';
import { ctaOnly,origin } from '../version.js';

const req = {shop:'a',period:'test-period',id:'r1',digest:'d1',limit:5};
function setup(t, file=':memory:') {
  const db = new DatabaseSync(file,{timeout:5000});
  setupLedger(db);
  db.exec('CREATE TABLE delivery(id TEXT PRIMARY KEY); CREATE TABLE terminal(shop TEXT,id TEXT,status TEXT,PRIMARY KEY(shop,id))');
  t.after(()=>{db.close(); if(file!==':memory:') unlinkSync(file);});
  return db;
}
function events(db) {
  return row=>db.prepare('INSERT INTO terminal VALUES(?,?,?)').run(row.shop,row.request_id,row.status);
}
const save=db=>id=>db.prepare('INSERT INTO delivery VALUES(?)').run(id);
test('E03: two worker connections race after 4/5 debits, exactly one new delivery',async t=>{
  const file=join(tmpdir(),`lumi-${randomUUID()}.sqlite`);
  const db=setup(t,file),api=ledger(db);
  for(let i=0;i<4;i++) {
    const id=`done${i}`;
    api.reserve({...req,id});api.settle('a',id,save(db));
  }
  const gate=new SharedArrayBuffer(4);
  const workers=['x','y'].map(id=>new Worker(new URL('../race-worker.js',import.meta.url),{workerData:{file,gate,request:{...req,id}}}));
  await Promise.all(workers.map(w=>once(w,'message')));
  const results=workers.map(w=>once(w,'message'));
  const exits=workers.map(w=>once(w,'exit'));
  Atomics.store(new Int32Array(gate),0,1); Atomics.notify(new Int32Array(gate),0);
  assert.deepEqual((await Promise.all(results)).flat().sort(),['blocked','succeeded']);
  await Promise.all(exits);
  assert.equal(db.prepare('SELECT count(*) n FROM delivery').get().n,5);
});
test('S10: request replay before and after commit, cross-shop isolation, mismatched input',t=>{
  const db=setup(t),api=ledger(db,{onTerminal:events(db)});
  assert.equal(api.reserve(req).acquired,true);
  assert.equal(api.reserve(req).acquired,false);
  assert.equal(api.status('b','r1'),undefined);
  assert.throws(()=>api.reserve({...req,digest:'changed'}),/REQUEST_CONFLICT/);
  const saved=api.settle('a','r1',save(db));
  assert.equal(api.reserve(req).row.post_id,saved.post_id);
  assert.equal(api.settle('a','r1').status,'succeeded');
  assert.equal(db.prepare('SELECT count(*) n FROM terminal').get().n,1);
});
test('E04: interrupted persist rolls back; failure releases reservation; expiry blocks late results',t=>{
  let at=0;
  const db=setup(t),api=ledger(db,{now:()=>at,leaseMs:10,onTerminal:events(db)});
  const last={...req,limit:1};api.reserve(last);
  assert.throws(()=>api.settle('a','r1',id=>{save(db)(id);throw Error('write failed');}),/write failed/);
  assert.equal(api.settle('a','r1').status,'failed');
  assert.equal(api.reserve({...last,id:'r2'}).acquired,true);
  at=10;
  const restarted=ledger(db,{now:()=>at,onTerminal:events(db)});
  assert.equal(restarted.reserve({...last,id:'r3'}).acquired,true);
  assert.equal(api.settle('a','r2',save(db)).status,'expired');
  assert.equal(db.prepare('SELECT count(*) n FROM delivery').get().n,0);
});
test('D06/D07: non-report edits do not inherit views; report entry must match parent',()=>{
  const p={id:'v1',shop:'a',campaign:'c',headline:'Old',body:'Body',cta:'Learn more'};
  const v={id:'view',type:'single',shop:'a',post:'v1',campaign:'c',visibleAt:3};
  assert.deepEqual(origin('a','new'),{parent:null,report:null});
  assert.equal(origin('a','direct',p).report,null);
  assert.throws(()=>origin('a','report',p,v),/BAD_REPORT/);
  const confirmed={...p,confirmedAt:2};
  assert.equal(origin('a','direct',confirmed).report,null);
  assert.throws(()=>origin('a','direct',confirmed,v),/BAD_ENTRY/);
  for (const patch of [{shop:'b'},{post:'v2'},{campaign:'other'},{type:'comparison'},{visibleAt:1}]) {
    assert.throws(()=>origin('a','report',confirmed,{...v,...patch}),/BAD_REPORT/);
  }
  assert.deepEqual(origin('a','report',confirmed,v),{parent:'v1',report:'view',campaign:'c'});
  assert.deepEqual(ctaOnly(p,{headline:'Wrong',body:'Wrong',cta:'Try it'}),{headline:'Old',body:'Body',cta:'Try it'});
});
