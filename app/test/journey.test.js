// E-01 feasibility probe: isolated sample records and a real ephemeral localhost redirect.
// No UI visibility claims, payment provider, live model, or production event ingestion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { unlinkSync } from 'node:fs';
import { origin } from '../version.js';
import { ledger, setupLedger } from '../ledger.js';

test('D05/D07/D11: first touch -> registration -> redirect -> reported revision -> simulated payment -> reopen',async t=>{
  const file=join(tmpdir(),`lumi-flow-${randomUUID()}.sqlite`);
  let db=new DatabaseSync(file);
  t.after(()=>{if(db.isOpen) db.close();unlinkSync(file);});
  setupLedger(db);
  db.exec(`CREATE TABLE touch(anon TEXT PRIMARY KEY,utm TEXT);
    CREATE TABLE shop(id TEXT PRIMARY KEY,utm TEXT);
    CREATE TABLE post(id TEXT PRIMARY KEY,shop TEXT,campaign TEXT,parent TEXT,report TEXT,link TEXT UNIQUE,confirmed INTEGER);
    CREATE TABLE click(link TEXT);
    CREATE TABLE payment(provider TEXT,tx TEXT,utm TEXT,test INTEGER,PRIMARY KEY(provider,tx));`);
  const visit = raw=>{
    const url=new URL(raw,'https://lumi.invalid');
    const source=Object.fromEntries([...url.searchParams].filter(([k])=>k.startsWith('utm_')));
    db.prepare('INSERT OR IGNORE INTO touch VALUES (?,?)').run('a',JSON.stringify(source));
  };
  visit('/?utm_source=ig&utm_campaign=launch');visit('/?utm_source=email');
  db.exec(`INSERT INTO shop SELECT 's',utm FROM touch WHERE anon='a'`);
  const api=ledger(db);
  function deliver(id,source) {
    assert.equal(api.reserve({shop:'s',period:'trial',id,digest:id,limit:5}).acquired,true);
    const result=api.settle('s',id,post=>db.prepare('INSERT INTO post VALUES (?,?,?,?,?,?,NULL)')
      .run(post,'s',source.campaign??randomUUID(),source.parent,source.report,randomUUID().slice(0,12)));
    return db.prepare('SELECT * FROM post WHERE id=?').get(result.post_id);
  }
  const original=deliver('first',origin('s','new'));
  const server=createServer((req,res)=>{
    const path=new URL(req.url,'http://localhost').pathname;
    if(path==='/product/p1') return res.end('p1');
    const row=db.prepare('SELECT link FROM post WHERE link=?').get(path.slice(3));
    if(!row || !path.startsWith('/r/')) return res.writeHead(404).end();
    db.prepare('INSERT INTO click VALUES(?)').run(row.link);
    res.writeHead(302,{location:'/product/p1'}).end();
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  try {
    const response=await fetch(`http://127.0.0.1:${server.address().port}/r/${original.link}?utm_source=buyer`);
    assert.equal(response.redirected,true);
    assert.equal(await response.text(),'p1');
  } finally {server.close();await once(server,'close');}
  const confirm=db.prepare('UPDATE post SET confirmed=100 WHERE id=? AND confirmed IS NULL');
  assert.equal(confirm.run(original.id).changes,1);
  assert.equal(confirm.run(original.id).changes,0);
  const parent=db.prepare('SELECT *,confirmed AS confirmedAt FROM post WHERE id=?').get(original.id);
  const view={shop:'s',post:parent.id,type:'single',id:'view1',campaign:parent.campaign,visibleAt:101};
  const revision=deliver('second',origin('s','report',parent,view));
  assert.notEqual(original.link,revision.link);
  assert.equal(revision.parent,original.id);
  assert.equal(revision.report,view.id);
  assert.equal(revision.campaign,original.campaign);
  const payment=db.prepare(`INSERT OR IGNORE INTO payment SELECT 'demo','t1',utm,1 FROM shop WHERE id='s'`);
  assert.equal(payment.run().changes,1);assert.equal(payment.run().changes,0);
  db.close();db=new DatabaseSync(file);
  const counts=db.prepare('SELECT count(*) AS n FROM click WHERE link=?');
  assert.equal(counts.get(original.link).n,1);assert.equal(counts.get(revision.link).n,0);
  assert.equal(db.prepare('SELECT utm FROM payment WHERE test=1').get().utm,JSON.stringify({utm_source:'ig',utm_campaign:'launch'}));
});
