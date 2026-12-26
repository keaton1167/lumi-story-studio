import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {unlinkSync} from 'node:fs';
import {startHarness,request} from '../http-harness.js';
import {paidCohort,republication} from '../metrics.js';

async function setup(t,options={}) {
  const h=await startHarness(options);
  t.after(()=>h.close());
  const b=h.browser();
  await b('/api/session?utm_source=email&ttclid=original');
  const scene=async scene=>{
    const result=await b('/api/demo',{action:'open',scene});
    assert.equal(result.demo?.scene,scene);
    return b(result.signed_in?'/api/workspace':'/api/session');
  };
  return {...h,b,scene};
}
const visible=(b,name,view_token)=>b('/api/visible',{name,view_token,visible:true});
const fault=(b,fault)=>b('/api/demo',{action:'fault',fault});
const payment=(wall_token)=>({transaction_id:randomUUID(),simulate:true,wall_token});
const config={key:'offline',model:'deepseek-flash',base:'https://api.deepseek.com'};
function reply(content) {
  const frame={choices:[{delta:{content},finish_reason:'stop'}]};
  return new Response(`data: ${JSON.stringify(frame)}\n\ndata: [DONE]\n\n`);
}

test('D2 signup snapshot, visitor isolation, demo reset/exit and separate sample metrics',async t=>{
  const {store,b,scene,browser}=await setup(t);
  const shop=await b('/api/signup',{name:'My original store'});
  assert.deepEqual(shop,await b('/api/workspace'));
  assert.equal(shop.products.length,3);assert.deepEqual(shop.campaigns,[]);
  assert.equal(shop.quota.left,5);assert.equal(shop.demo,null);
  assert.equal((await b('/api/demo/metrics')).http,403);
  assert.equal((await fault(b,'delivery')).http,403);
  const s=await scene('returning');
  assert.notEqual(shop.merchant_id,s.merchant_id);
  assert.equal(s.campaigns.length,2);assert.equal(s.resume.kind,'report');
  assert.ok(s.posts.every(p=>p.sample_history));
  assert.equal(store.get('SELECT count(*) n FROM events').n,1);
  const outsider=browser();await outsider('/api/session');
  assert.equal((await outsider('/api/demo/metrics')).http,403);
  const metrics=await b('/api/demo/metrics');
  assert.ok(metrics.is_sample);assert.equal(metrics.m3.pending,30);
  assert.equal(republication(store.db,Date.now()).rate,null);
  assert.equal(paidCohort(store.db,{start:0,end:Date.now(),asOf:Date.now(),sources:['email']}).renewal.rate,null);
  await b('/api/demo-payment',payment());
  await b('/api/demo',{action:'reset'});
  const reset=await b('/api/workspace');
  assert.notEqual(reset.merchant_id,s.merchant_id);assert.equal(reset.quota.plan,'Free');
  assert.equal((await b('/api/report',{post_ids:[s.posts[0].id]})).http,404);
  await b('/api/demo',{action:'exit'});
  assert.deepEqual(await b('/api/workspace'),shop);
  assert.equal(JSON.parse(store.get('SELECT attribution FROM shop WHERE id=?',shop.merchant_id).attribution).ttclid,'original');
  assert.equal((await scene('first_visit')).signed_in,false);
  assert.equal((await b('/api/workspace')).http,401);
  assert.equal(store.get("SELECT count(*) n FROM events WHERE name='signup_completed'").n,1);
});

test('D2 quota wall is stable on SSE replay and GET, upgrade restores draft but never authorizes a new run',async t=>{
  const {store,b,scene}=await setup(t);
  const s=await scene('exhausted');
  assert.equal(s.quota.left,0);assert.equal(s.quota.sample_used,5);
  const p=s.posts[0];
  const report=await b('/api/report',{post_ids:[p.id]});
  await visible(b,'report_viewed',report.view_token);
  const req=request({entry:'report',scope:'cta',product_id:p.product,parent_id:p.id,report_view_id:report.view_token});
  const denied=await b('/api/run',req,true);
  assert.equal(denied.frames.length,1);assert.equal(denied.frames[0].name,'run.result');
  assert.equal(denied.next,'show_wall');assert.equal(denied.wall.reason,'quota');
  const read=()=>b('/api/run?id='+req.request_id);
  assert.deepEqual((await read()).wall,denied.wall);
  assert.deepEqual((await b('/api/run',req)).wall,denied.wall);
  const count=name=>store.get('SELECT count(*) n FROM events WHERE name=?',name).n;
  assert.equal(count('paywall_viewed'),0);assert.equal(count('generation_finished'),1);
  for(let i=0;i<2;i++) await visible(b,'paywall_viewed',denied.wall.view_token);
  assert.equal(count('paywall_viewed'),1);
  const pay=payment(denied.wall.view_token);
  const upgraded=await b('/api/demo-payment',pay);
  assert.deepEqual(upgraded.next,{action:'await_authorization',request_id:req.request_id});
  assert.equal(upgraded.quota.left,95);
  const recovered=await read();
  assert.equal(recovered.status,'blocked');assert.equal(recovered.next,'await_authorization');
  assert.equal(recovered.wall,undefined);assert.equal(recovered.input.confirm_credit,undefined);
  assert.equal(recovered.input.report_view_id,report.view_token);
  assert.equal((await b('/api/run',{...recovered.input,request_id:randomUUID()})).error,'CONFIRM_CREDIT');
  assert.equal(store.get('SELECT count(*) n FROM model_usage').n,0);
  assert.equal(count('generation_finished'),1);assert.equal(count('report_viewed'),1);
});

test('D2 Compare keeps the two selected campaigns; failed payment remains Free, replay does not record views',async t=>{
  const {b,scene,store}=await setup(t);
  const s=await scene('returning');
  const campaign_ids=s.campaigns.map(c=>c.id).reverse();
  const denied=await b('/api/report',{campaign_ids});
  assert.equal(denied.wall.reason,'cross_campaign');
  const pay=payment(denied.wall.view_token);
  await fault(b,'payment');
  assert.equal((await b('/api/demo-payment',pay)).error,'DEMO_PAYMENT_FAILURE');
  assert.equal((await b('/api/workspace')).quota.plan,'Free');
  assert.equal((await b('/api/demo-payment',payment('wrong_token'))).http,404);
  const receipt=await b('/api/demo-payment',pay);
  assert.deepEqual(receipt.next,{action:'load_comparison',campaign_ids});
  assert.deepEqual(await b('/api/demo-payment',pay),receipt);
  const report=await b('/api/report',{campaign_ids:receipt.next.campaign_ids});
  assert.deepEqual(report.rows.map(r=>r.full_window),[true,false]);
  assert.deepEqual(report.rows.map(r=>r.valid_clicks),[2,3]);
  assert.equal(store.get('SELECT count(*) n FROM events').n,1);
  assert.equal((await visible(b,'report_viewed',report.view_token)).recorded,true);
  assert.equal((await visible(b,'report_viewed',report.view_token)).recorded,false);
});

test('D2 one-shot report error is not zero, failed delivery releases, explicit exit retires report and keeps replay',async t=>{
  const {b,scene,store}=await setup(t);
  const s=await scene('zero'),p=s.posts[0];
  const load=()=>b('/api/report',{post_ids:[p.id]});
  await fault(b,'report');
  const error=await load();assert.equal(error.http,503);assert.equal(error.rows,undefined);
  const report=await load();assert.equal(report.rows[0].valid_clicks,0);
  await visible(b,'report_viewed',report.view_token);
  const req=request({entry:'report',parent_id:p.id,product_id:p.product,report_view_id:report.view_token});
  await fault(b,'delivery');
  const result=await b('/api/run',req,true);
  assert.equal(result.frames[0].data.quota.reserved,1);
  assert.equal(result.error,'DEMO_DELIVERY_FAILURE');assert.equal(result.quota.reserved,0);
  assert.equal(result.quota.used,s.quota.used);assert.equal(result.next,'await_authorization');
  assert.equal((await b('/api/workspace')).resume.request_id,req.request_id);
  assert.equal(store.get('SELECT count(*) n FROM model_usage').n,0);
  assert.ok((await b('/api/context/close',{thread:req.thread,report_view_id:req.report_view_id})).closed);
  assert.equal((await b('/api/workspace')).resume.kind,'report');
  assert.equal((await b('/api/run',{...req,request_id:randomUUID(),thread:randomUUID()})).error,'BAD_ORIGIN');
  assert.equal((await b('/api/run',{...req,request_id:randomUUID()})).error,'NEW_THREAD_REQUIRED');
  assert.equal((await b('/api/run',req)).status,'failed');
  assert.equal((await b('/api/run',request())).error,'NO_KEY');
});

test('D2 newer chat resumes ahead of old unpublished card; stale context cannot change an isolated demo',async t=>{
  const {b,scene,base}=await setup(t,{config,transport:async()=>reply('What is the goal?')});
  const s=await scene('unpublished');assert.equal(s.resume.kind,'unpublished');
  const req=request({mode:'chat',confirm_credit:false});
  const chat=await b('/api/run',req,true);
  assert.equal(chat.next,'continue');assert.equal(chat.quota.used,s.quota.used);
  assert.equal((await b('/api/workspace')).resume.request_id,req.request_id);
  const [turn]=await b('/api/thread?id='+req.thread);
  assert.equal(turn.answer,chat.answer);assert.equal(turn.input.message,req.message);
  assert.equal(turn.input.confirm_credit,undefined);assert.equal(turn.output,undefined);
  await b('/api/context/close',{thread:req.thread});
  assert.deepEqual((await b('/api/workspace')).resume,s.resume);
  const session=await fetch(base+'/api/session');
  const headers={cookie:session.headers.get('set-cookie').split(';')[0],'content-type':'application/json','x-lumi-context':(await session.json()).context_id};
  const open=()=>fetch(base+'/api/demo',{method:'POST',headers,body:JSON.stringify({action:'open',scene:'zero'})});
  assert.equal((await open()).status,200);assert.equal((await (await open()).json()).error,'CONTEXT_CHANGED');
});

test('D2 file DB restart: same session, locked wall, payment continuation, task and committed card survive',async t=>{
  const file=join(tmpdir(),`lumi-d2-${randomUUID()}.sqlite`);
  t.after(()=>unlinkSync(file));
  let calls=0;
  const launch=()=>startHarness({file,config,transport:async()=>{
    calls++;return reply(JSON.stringify({headline:'Warm glow',body:'Amber and cedar',cta:'Explore the scent'}));
  }});
  let h=await launch();
  try {
    const session=await fetch(h.base+'/api/session');
    const cookie=session.headers.get('set-cookie').split(';')[0];
    const call=async(path,data)=>{
      const response=await fetch(h.base+'/api/'+path,{method:data?'POST':'GET',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(data)});
      assert.equal(response.status,200);return response.json();
    };
    await call('demo',{action:'open',scene:'exhausted'});
    const req=request();
    const blocked=await call('run',req);
    await h.close();h=await launch();
    assert.equal((await call('workspace')).resume.request_id,req.request_id);
    const saved=await call('run?id='+req.request_id);
    assert.deepEqual(saved.wall,blocked.wall);
    const pay=payment(saved.wall.view_token);
    const paid=await call('demo-payment',pay);
    assert.equal(paid.next.action,'await_authorization');assert.equal(calls,0);
    const authorized={...saved.input,request_id:randomUUID(),confirm_credit:true};
    const delivery=await call('run',authorized);
    assert.equal(delivery.quota.left,94);assert.equal(delivery.card.sample_history,false);
    await h.close();h=await launch();
    const replay=await call('run',authorized);
    assert.deepEqual(replay.card,delivery.card);assert.equal(calls,1);
    assert.equal((await call('demo-payment',pay)).quota.left,94);
    assert.equal((await call('workspace')).resume.post_id,delivery.card.id);
    assert.equal(h.store.get('SELECT count(*) n FROM payment').n,1);
  } finally {await h.close();}
});

test('D2 in-flight result cannot be lost to context exit or demo reset',async t=>{
  const gate=Promise.withResolvers(),start=Promise.withResolvers();
  const {b,scene}=await setup(t,{config,transport:async()=>{start.resolve();await gate.promise;return reply('What mood?');}});
  await scene('zero');
  const req=request({mode:'chat',confirm_credit:false});
  const pending=b('/api/run',req,true);
  await start.promise;
  try {
    const live=await b('/api/run?id='+req.request_id);
    assert.equal(live.next,'poll');assert.equal(live.quota.reserved,0);
    assert.equal((await b('/api/context/close',{thread:req.thread})).error,'THREAD_BUSY');
    assert.equal((await b('/api/demo',{action:'reset'})).error,'TASK_BUSY');
  } finally {gate.resolve();}
  assert.equal((await pending).answer,'What mood?');
});

test('D2 abandoned chat expires on status read, late text cannot overwrite the failure or create a debit',async t=>{
  let now=Date.UTC(2026,11,1);
  const gate=Promise.withResolvers(),start=Promise.withResolvers();
  const {b,store}=await setup(t,{now:()=>now,config,transport:async()=>{start.resolve();await gate.promise;return reply('A late answer.');}});
  await b('/api/signup',{name:'Recovery'});
  const req=request({mode:'chat',confirm_credit:false});
  const pending=b('/api/run',req);
  await start.promise;
  try {
    now+=90001;
    const expired=await b('/api/run?id='+req.request_id);
    assert.equal(expired.error,'INTERRUPTED');assert.equal(expired.next,'retry_chat');
  } finally {gate.resolve();}
  const result=await pending;
  assert.equal(result.status,'failed');assert.equal(result.answer,undefined);
  assert.equal(store.get('SELECT count(*) n FROM generation_requests').n,0);
});
