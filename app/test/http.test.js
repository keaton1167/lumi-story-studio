import { test } from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {unlinkSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {startHarness,request} from '../http-harness.js';

const config={base:'https://api.deepseek.com',key:'offline',model:'deepseek-flash'};
function response(value={headline:'Quiet evenings',body:'Amber and cedar',cta:'Shop now'}) {
  const content=typeof value==='string'?value:JSON.stringify(value);
  const data={choices:[{delta:{content},finish_reason:'stop'}],usage:{prompt_tokens:200,prompt_cache_hit_tokens:100,completion_tokens:30}};
  return new Response(`data: ${JSON.stringify(data)}\n\ndata: [DONE]\n\n`);
}
async function boot(t,overrides={}) {
  const h=await startHarness({config,transport:async()=>response(),...overrides});
  t.after(()=>h.close());
  const b=h.browser();
  await b('/api/session');await b('/api/signup',{name:'Studio test'});
  return {...h,b};
}
const seen=(b,name,view_token)=>b('/api/visible',{name,view_token,visible:true});

test('HTTP E02/E06/E07: all eight events survive reopen; actual 302s, visibility receipts, attribution and test isolation',async t=>{
  const file=join(tmpdir(),`lumi-http-${randomUUID()}.sqlite`);
  t.after(()=>unlinkSync(file));
  const {store,browser,base,close}=await startHarness({file,config,transport:async()=>response()});
  const b=browser();
  try {
    await b('/?utm_source=ig&utm_campaign=launch&ttclid=t1');
    await b('/api/session?utm_source=email');
    assert.equal(store.get('SELECT count(*) n FROM events').n,0);
    await seen(b,'landing_viewed');await seen(b,'landing_viewed');
    const shop=(await b('/api/signup',{name:'Studio test'})).merchant_id;
    assert.equal((await b('/api/signup',{name:'Studio test'})).merchant_id,shop);
    assert.equal((await b('/api/workspace')).posts.length,0);
    const first=request();
    const generated=await b('/api/run',first,true);
    assert.equal(generated.status,'succeeded');
    assert.equal(generated.frames.at(-2).name,'card.ready');
    const p=generated.card;
    assert.equal((await b('/api/run',first)).card.id,p.id);
    assert.equal((await b('/api/report',{post_ids:[p.id]})).http,409);
    assert.equal((await b('/api/publish',{post_id:p.id})).http,400);
    for(let i=0;i<2;i++) await b('/api/publish',{post_id:p.id,confirmed:true});
    const link=base+p.short_path;
    await fetch(link+'?test=1');await fetch(link,{method:'HEAD'});
    const clicked=await fetch(link+'?utm_source=buyer');
    assert.equal(clicked.url,base+'/products/p1');assert.match(await clicked.text(),/Amber & Cedar/);
    await fetch(link);
    const report=await b('/api/report',{post_ids:[p.id]});
    assert.equal(report.rows[0].valid_clicks,1);
    assert.deepEqual(store.all('SELECT reason FROM click ORDER BY rowid').map(c=>c.reason),['test','preview',null,'duplicate']);
    const edit=request({entry:'report',scope:'cta',parent_id:p.id,report_view_id:report.view_token});
    assert.equal((await b('/api/run',edit)).error,'BAD_ORIGIN');
    await seen(b,'report_viewed',report.view_token);await seen(b,'report_viewed',report.view_token);
    const second=(await b('/api/run',request())).card;
    await b('/api/publish',{post_id:second.id,confirmed:true});
    const deny=await b('/api/report',{post_ids:[p.id,second.id]});
    assert.equal(deny.http,403);
    assert.equal(store.get("SELECT count(*) n FROM events WHERE name='paywall_viewed'").n,0);
    await seen(b,'paywall_viewed',deny.wall.view_token);
    const pay={transaction_id:'demo01',simulate:true};
    assert.equal((await b('/api/demo-payment',pay)).charged,false);
    assert.equal((await b('/api/demo-payment',pay)).quota.plan,'Pro');
    await b('/api/publish',{post_id:second.id,confirmed:true});
    const compare=await b('/api/report',{post_ids:[p.id,second.id]});
    assert.equal(compare.report_type,'comparison');assert.equal(compare.rows[1].valid_clicks,0);
    assert.equal((await b('/api/visible',{visible:true,name:'payment_succeeded',view_token:report.view_token})).http,404);
  } finally {await close();}
  const db=new DatabaseSync(file);
  try {
    const events=db.prepare('SELECT * FROM events ORDER BY rowid').all();
    assert.equal(new Set(events.map(r=>r.name)).size,8);
    assert.equal(events.length,13);
    for(const e of events) {
      assert.ok(e.event_id && e.occurred_at && e.platform==='web' && e.is_test===1);
      if (e.name!=='landing_viewed') assert.ok(e.merchant_id);
      if (['landing_viewed','signup_completed','payment_succeeded'].includes(e.name)) {
        const data=JSON.parse(e.properties);
        assert.equal(data.utm_source,'ig');assert.equal(data.ttclid,'t1');
      }
    }
    assert.equal(db.prepare('SELECT count(*) n FROM events WHERE is_test=0').get().n,0);
  } finally {db.close();}
});

test('HTTP D06/D07/E09: direct edit, report edit, old versions, cross-shop denial and free consultation',async t=>{
  let turns=0;
  const {b,browser,store}=await boot(t,{transport:async(_,req)=>{
    const {messages}=JSON.parse(req.body);
    turns++;
    if(turns===1) return response('What tone?');
    if(turns===2) {assert.equal(messages[2].content,'What tone?');return response();}
    return turns<=4?response({cta:'Choose your scent'}):response();
  }});
  const initial=request();
  const chat=await b('/api/run',request({mode:'chat',thread:initial.thread,confirm_credit:false}),true);
  assert.equal(chat.quota.used,0);assert.equal(chat.answer,'What tone?');
  assert.ok(chat.frames.some(f=>f.name==='assistant.delta'));
  const a=(await b('/api/run',initial)).card;
  const direct=(await b('/api/run',request({entry:'direct',parent_id:a.id,scope:'cta'}))).card;
  assert.equal(direct.report,null);assert.equal(direct.body,a.body);assert.equal(direct.headline,a.headline);
  assert.notEqual(a.link,direct.link);assert.equal(direct.campaign,a.campaign);
  for(const p of [a,direct]) await b('/api/publish',{confirmed:true,post_id:p.id});
  assert.equal((await b('/api/report',{post_ids:[a.id,direct.id]})).report_type,'versions');
  const {view_token}=await b('/api/report',{post_ids:[a.id]});
  const v=await seen(b,'report_viewed',view_token);
  const edit=request({entry:'report',parent_id:a.id,scope:'cta',report_view_id:v.report_view_id});
  const c=(await b('/api/run',edit)).card;
  assert.equal(c.version,3);assert.equal(c.parent,a.id);assert.equal(c.report,view_token);assert.notEqual(c.link,direct.link);
  assert.equal((await b('/api/run',{...edit,request_id:'different',parent_id:direct.id})).error,'BAD_ORIGIN');
  const other=(await b('/api/run',request())).card;
  await b('/api/publish',{post_id:other.id,confirmed:true});
  assert.equal((await b('/api/run',request({mode:'chat',entry:'direct',parent_id:other.id,compare_ids:[a.id]}))).http,403);
  assert.equal((await b('/api/run',request({mode:'chat',entry:'direct',parent_id:other.id,thread:initial.thread}))).error,'NEW_THREAD_REQUIRED');
  const outsider=browser();await outsider('/');await outsider('/api/signup',{name:'Studio test'});
  assert.equal((await outsider('/api/run',edit)).http,404);
  assert.equal((await outsider('/api/report',{post_ids:[a.id]})).http,404);
  assert.equal((await outsider('/api/run?id='+initial.request_id)).http,404);
  assert.equal((await outsider('/api/workspace')).quota.used,0);
  assert.equal(store.get('SELECT count(*) n FROM model_usage WHERE estimate_cny>0').n,5);
});

test('HTTP E03/E05/S10: last credit reserved, duplicate request, resume, zero-quota report',async t=>{
  const hold=Promise.withResolvers(),started=Promise.withResolvers();
  let calls=0;
  const {b,store}=await boot(t,{transport:async()=>{
    if(++calls===5){started.resolve();await hold.promise;}
    return response();
  }});
  for(let i=0;i<4;i++) assert.equal((await b('/api/run',request())).status,'succeeded');
  const last=request();
  const pending=b('/api/run',last);
  await started.promise;
  try {
    assert.equal((await b('/api/run',last)).status,'running');
    assert.equal((await b('/api/run',request())).error,'QUOTA_RESERVED');
  } finally {hold.resolve();}
  const a=await pending;
  const resumed=await b('/api/run?id='+last.request_id);
  assert.equal(resumed.card.id,a.card.id);assert.equal(resumed.quota.left,0);
  assert.equal((await b('/api/run',{...last,message:'Other'})).http,409);
  const denied=await b('/api/run',request());
  assert.equal(denied.wall.reason,'quota');assert.equal(calls,5);
  await b('/api/publish',{confirmed:true,post_id:a.card.id});
  assert.equal((await b('/api/report',{post_ids:[a.card.id]})).rows[0].valid_clicks,0);
  assert.equal(store.get('SELECT count(*) n FROM post').n,5);
});

test('HTTP E04: no authorization, malformed card, provider interruption, no fake success',async t=>{
  let i=0;
  const {b,store}=await boot(t,{transport:async()=>++i<=2?response('not JSON'):new Response('data: {}\n\n')});
  assert.equal((await b('/api/run',request({confirm_credit:false}))).http,409);
  for(const error of ['INVALID_CARD','INCOMPLETE_STREAM']) {
    const attempt=request(),r=await b('/api/run',attempt,true);
    assert.equal(r.status,'failed');assert.equal(r.error,error);assert.equal(r.input.message,attempt.message);
    assert.equal(r.quota.left,5);assert.equal(r.quota.reserved,0);assert.ok(!r.card);
    assert.equal((await b('/api/run',attempt)).status,'failed');
  }
  assert.equal(i,3);assert.equal(store.get('SELECT count(*) n FROM post').n,0);
  assert.equal(store.get("SELECT count(*) n FROM events WHERE name='generation_finished'").n,2);
  assert.equal(store.get('SELECT count(*) n FROM model_usage WHERE estimate_cny IS NULL').n,1);
});

test('HTTP S10: disconnected SSE reader can recover the one committed card by request id',async t=>{
  const gate=Promise.withResolvers();
  let calls=0;
  const {base}=await boot(t,{transport:async()=>{calls++;await gate.promise;return response();}});
  const cookie=(await fetch(base+'/')).headers.get('set-cookie').split(';')[0];
  const headers={cookie,'content-type':'application/json'};
  await fetch(base+'/api/signup',{method:'POST',headers,body:JSON.stringify({name:'Studio test'})});
  const input=request();
  const send=()=>fetch(base+'/api/run',{method:'POST',headers,body:JSON.stringify(input)});
  const r=await fetch(base+'/api/run',{method:'POST',headers:{...headers,accept:'text/event-stream'},body:JSON.stringify(input)});
  try {
    const reader=r.body.getReader();
    assert.match(new TextDecoder().decode((await reader.read()).value),/run.started/);
    await reader.cancel();
    assert.equal((await (await send()).json()).status,'running');
  } finally {gate.resolve();}
  const saved=await (await fetch(base+'/api/run?id='+input.request_id,{headers})).json();
  assert.equal(saved.status,'succeeded'); assert.equal(saved.quota.used,1);
  assert.equal((await (await send()).json()).card.id,saved.card.id);assert.equal(calls,1);
});

test('HTTP E01/E04: missing key, timeout and invalid tool release quota; no fake answer',async t=>{
  const noKey=await boot(t,{config:{...config,key:''}});
  assert.equal((await noKey.b('/health')).modelConfigured,false);
  const fail=await noKey.b('/api/run',request());
  assert.equal(fail.error,'NO_KEY');assert.equal(fail.quota.left,5);
  const {b,store}=await boot(t,{transport:async()=>{throw new DOMException('timeout','TimeoutError');}});
  const timeout=await b('/api/run',request());
  assert.equal(timeout.error,'MODEL_TIMEOUT'); assert.equal(timeout.quota.left,5);
  assert.equal(store.get('SELECT count(*) n FROM post').n,0);
  const tool={index:0,id:'c',function:{name:'get_product_details',arguments:'{"product_id":"wrong"}'}};
  const frame={choices:[{delta:{tool_calls:[tool]},finish_reason:'tool_calls'}]};
  const invalid=await boot(t,{transport:async()=>new Response(`data: ${JSON.stringify(frame)}\n\ndata: [DONE]\n\n`)});
  const result=await invalid.b('/api/run',request(),true);
  assert.equal(result.error,'BAD_TOOL_ARGS');assert.equal(result.quota.left,5);
  assert.ok(result.frames.some(f=>f.name==='tool.failed'));
});

import {republication,paidCohort} from '../metrics.js';
const hour=3600000;
const publish=(b,p)=>b('/api/publish',{post_id:p.id,confirmed:true});
const create=async(b,extra)=> (await b('/api/run',request(extra))).card;

test('D1 signup needs a name; workspace resumes pending version before latest confirmed report',async t=>{
  const {browser}=await boot(t);
  const user=browser();
  assert.equal((await user('/')).signed_in,false);
  assert.equal((await user('/api/signup',{name:'  '})).http,400);
  assert.equal((await user('/api/workspace')).http,401);
  await user('/api/signup',{name:'My shop'});
  const initial=await user('/api/workspace');
  assert.equal(initial.name,'My shop');assert.equal(initial.resume.kind,'choose_product');
  const a=await create(user), b=await create(user);
  await publish(user,b);
  assert.deepEqual((await user('/api/workspace')).resume,{kind:'unpublished',post_id:a.id});
  await publish(user,a);
  assert.deepEqual((await user('/api/workspace')).resume,{kind:'report',post_id:a.id});
  assert.equal((await user('/api/metrics')).http,404);
});

test('P-02: only confirmed campaigns gate comparison, last confirmed not highest version, [0h,24h) and partial window',async t=>{
  let at=Date.UTC(2026,2,10);
  const {b,base}=await boot(t,{now:()=>at});
  const a=await create(b),a2=await create(b,{entry:'direct',parent_id:a.id}),other=await create(b);
  const selection={campaign_ids:[a.campaign,other.campaign]};
  const compare=()=>b('/api/report',selection);
  await publish(b,a2);await fetch(base+a2.short_path);
  assert.equal((await compare()).error,'NO_PUBLISHED_VERSION');
  assert.equal((await b('/api/report',{campaign_ids:[a.campaign,a.campaign]})).error,'SELECT_TWO_CAMPAIGNS');
  at+=hour;await publish(b,a);await fetch(base+a.short_path);
  at+=23*hour;await publish(b,other);await fetch(base+other.short_path);
  assert.equal((await compare()).wall.reason,'cross_campaign');
  await b('/api/demo-payment',{simulate:true,transaction_id:'upgrade'});
  at+=hour;await fetch(base+a.short_path);
  const {rows}=await compare();
  assert.equal(rows[0].post_id,a.id);assert.equal(rows[0].version,1);
  assert.equal(rows[0].observed_ms,24*hour);assert.equal(rows[0].full_window,true);
  assert.equal(rows[0].valid_clicks,1);assert.equal(rows[1].valid_clicks,1);
  assert.equal(rows[1].observed_ms,hour);assert.equal(rows[1].full_window,false);
  assert.equal((await b('/api/report',{post_ids:[a.id]})).rows[0].valid_clicks,2);
});

test('D09: fifth delivery no wall, upgrade preserves five, Pro depletion no upsell, UTC rollover independent of subscription',async t=>{
  let at=Date.UTC(2026,11,31,23,59,59);
  const {b,store}=await boot(t,{now:()=>at});
  for(let i=0;i<5;i++) assert.ok(!(await b('/api/run',request())).wall);
  const denied=request();
  assert.equal((await b('/api/run',denied)).wall.reason,'quota');
  const pay=await b('/api/demo-payment',{transaction_id:'upgrade',simulate:true});
  assert.equal(pay.quota.left,95);assert.equal(pay.quota.reset_at,Date.UTC(2027,0,1));
  assert.equal((await b('/api/run',denied)).status,'blocked');
  assert.equal(store.get('SELECT count(*) n FROM post').n,5);
  for(let i=0;i<95;i++) assert.ok(await create(b));
  const empty=await b('/api/run',request());
  assert.equal(empty.error,'QUOTA_EXHAUSTED');assert.equal(empty.wall,undefined);
  assert.equal(empty.quota.reset_at,Date.UTC(2027,0,1));
  at+=1000;
  assert.equal((await b('/api/workspace')).quota.left,100);
  assert.equal(store.get('SELECT period_end FROM payment').period_end,Date.UTC(2027,0,31,23,59,59));
});

test('E08: A report to B to C only C published does not count. Zero-click direct B counts once at 168h.',async t=>{
  let at=Date.UTC(2026,1,2);
  const {store,b}=await boot(t,{now:()=>at});
  // Isolated fixture only: production query must exclude local test accounts by default.
  const a=await create(b);await publish(b,a);
  const first=at;
  at+=hour;
  const v=await b('/api/report',{post_ids:[a.id]});
  assert.equal(v.rows[0].valid_clicks,0);
  await seen(b,'report_viewed',v.view_token);
  const second=await create(b,{entry:'report',parent_id:a.id,report_view_id:v.view_token});
  const third=await create(b,{entry:'direct',parent_id:second.id});
  assert.equal(third.report,null);await publish(b,third);
  const unrelated=await create(b);await publish(b,unrelated);
  const read=()=>republication(store.db,at);
  assert.equal(read().pending,0);
  store.run('UPDATE shop SET is_test=0');
  assert.equal(read().pending,1);assert.equal(read().rate,null);
  at=first+168*hour;
  assert.equal(read().denominator,1);assert.equal(read().numerator,0);
  await publish(b,second);await publish(b,second);
  assert.equal(read().numerator,1);assert.equal(read().next,'extend');
});

test('E08: designated first-payers, refunded transactions, 42 of 70 mature, 30 pending',async t=>{
  const {store}=await boot(t);
  const start=Date.UTC(2026,1,1),end=Date.UTC(2026,2,1),asOf=end+240*hour;
  const read=()=>paidCohort(store.db,{start,end,asOf,sources:['ig','email']});
  assert.equal(read().renewal.rate,null);
  for(let i=0;i<103;i++) {
    const id='m'+i,attrib=JSON.stringify({utm_source:i===100?'referral':'ig'});
    store.run('INSERT INTO shop(id,registered,attribution,is_test) VALUES(?,?,?,?)',id,start,attrib,+(i===101));
    const due=i<70?end:end+120*hour;
    function insert(no,date,refund) {
      store.run(`INSERT INTO payment VALUES('sandbox',?,?,?,?,?,19,'USD',?,?,0,?)`,id+'-'+no,id,id,no,due,date,attrib,refund?date+1:null);
    }
    insert(1,start+1,i===102);
    if(i<43) insert(2,due+10,i===42);
    if(i===43) insert(2,due+169*hour,false);
  }
  const result=read();
  assert.equal(result.firstPaid,100);
  assert.deepEqual(result.renewal,{target:.6,numerator:42,denominator:70,pending:30,rate:.6});
});

test('D04: chat may not return card JSON or a new link; draft fields are not delivery links',async t=>{
  let turn=0;
  const {b,store}=await boot(t,{transport:async()=>++turn===2?response('https://example.invalid/r/fake'):response()});
  for(let i=0;i<2;i++) {
    const r=await b('/api/run',request({mode:'chat',message:'Generate a full Story now.'}),true);
    assert.equal(r.error,'INVALID_CONSULTATION');assert.equal(r.quota.used,0);
    assert.equal(r.frames.some(f=>f.name==='card.ready'||f.name==='assistant.delta'),false);
  }
  assert.equal(store.get('SELECT count(*) n FROM generation_requests').n,0);
  const delivery=await b('/api/run',request(),true);
  assert.equal(delivery.frames[0].data.quota.reserved,1);
  assert.deepEqual(delivery.frames.filter(f=>f.name==='draft.field').map(f=>f.data.field),['headline','body','cta']);
  assert.ok(!JSON.stringify(delivery.frames.slice(0,-2)).includes(delivery.card.link));
});

test('D07: visible origin survives chat and failed delivery, closes on success, replay still recovers',async t=>{
  let turn=0;
  const {b}=await boot(t,{transport:async()=>{
    turn++;
    if(turn===2) return response('Try a scent-led angle.');
    if(turn===3||turn===4) return response('invalid');
    return response();
  }});
  const a=await create(b);await publish(b,a);
  const view=await b('/api/report',{post_ids:[a.id]});
  await seen(b,'report_viewed',view.view_token);
  const source={entry:'report',parent_id:a.id,report_view_id:view.view_token};
  assert.equal((await b('/api/run',request({...source,mode:'chat'}))).quota.used,1);
  assert.equal((await b('/api/run',request(source))).status,'failed');
  const attempt=request(source);
  const r=await b('/api/run',attempt);
  assert.equal(r.card.report,view.view_token);
  assert.equal((await b('/api/run',attempt)).card.id,r.card.id);
  assert.equal((await b('/api/run',request(source))).error,'BAD_ORIGIN');
});

test('E02: a pre-confirmation visit must not suppress the first post-confirmation click',async t=>{
  let time=Date.UTC(2026,11,1);
  const {base,b,store}=await boot(t,{now:()=>time});
  const {card}=await b('/api/run',request());
  const visit=async()=>assert.equal((await fetch(base+card.short_path,{redirect:'manual'})).status,302);
  await visit();
  time+=1000;
  await b('/api/publish',{post_id:card.id,confirmed:true});
  const count=async()=>(await b('/api/report',{post_ids:[card.id]})).rows[0].valid_clicks;
  assert.equal(await count(),0);
  await visit();assert.equal(await count(),1);
  time+=29999;await visit();assert.equal(await count(),1);
  time+=1;await visit();assert.equal(await count(),2);
  assert.deepEqual(store.all('SELECT reason FROM click ORDER BY rowid').map(c=>c.reason),['unpublished',null,'duplicate',null]);
});

test('P0: a legacy repeated question becomes a distinct JSON task; one repair preserves context, usage and a single debit',async t=>{
  const calls=[];
  const {b,store}=await boot(t,{transport:async(_,req)=>{
    calls.push(JSON.parse(req.body));
    if(calls.length<=2)return response('Try the cedar note.');
    if(calls.length===3)return response({headline:'Rejected draft',body:'Not a final card'});
    return response();
  }});
  const req=request({message:'What do shoppers like?'});
  for(const message of ['No discounts. Focus on evenings.',req.message]){
    const chat=await b('/api/run',request({mode:'chat',thread:req.thread,message}));
    assert.equal(chat.quota.used,0);
  }
  const r=await b('/api/run',req,true);
  assert.equal(r.status,'succeeded');assert.equal(r.quota.used,1);assert.equal(r.quota.reserved,0);
  assert.equal(calls[0].response_format,undefined);assert.equal(calls[2].tool_choice,'auto');assert.equal(calls[3].tools,undefined);
  for(const call of calls.slice(2)) {
    assert.equal(call.response_format.type,'json_object');
    assert.equal(call.messages.filter(m=>m.content===req.message).length,1);
    assert.match(call.messages[1].content,/No discounts/);assert.match(call.messages.at(-1).content,/JSON/);
    assert.doesNotMatch(JSON.stringify(call.messages),/Rejected draft/);
  }
  const reset=r.frames.findIndex(f=>f.name==='draft.reset');assert.ok(reset>0);
  assert.deepEqual(r.frames.slice(reset).filter(f=>f.name==='draft.field').map(f=>f.data.text),[r.card.headline,r.card.body,r.card.cta]);
  assert.equal(r.frames.filter(f=>f.name==='card.ready').length,1);
  assert.deepEqual((await b('/api/run',req)).card,r.card);assert.equal(calls.length,4);
  assert.equal(store.get('SELECT count(*) n FROM model_usage WHERE request_id=? AND estimate_cny IS NOT NULL',req.request_id).n,2);
  assert.equal(store.get('SELECT count(*) n FROM post').n,1);
  assert.equal(store.get("SELECT count(*) n FROM events WHERE name='generation_finished'").n,1);
  assert.deepEqual({...store.get('SELECT round,reason,field,retry FROM card_rejections')},{round:1,reason:'MISSING_FIELD',field:'cta',retry:1});
});

test('P0: blank, malformed, unsafe and extra fields are rejected twice, sanitized and released; fresh authorization succeeds',async t=>{
  const base={headline:'Warm glow',body:'Cedar',cta:'Explore scents'};
  const cases=[['  ','EMPTY_OUTPUT'],['secret-in-bad-json','JSON_PARSE'],[[],'OBJECT_REQUIRED'],
    [{...base,body:12},'FIELD_TYPE'],[{...base,cta:'  '},'EMPTY_FIELD'],[{...base,cta:'https://example.org/secret'},'LINK_IN_FIELD'],
    [{...base,body:'a'.repeat(1001)},'FIELD_TOO_LONG'],[{...base,secret:'private'},'EXTRA_FIELD']];
  let value,calls=0;
  const {b,store}=await boot(t,{transport:async()=>{calls++;return response(value);}});
  const thread=randomUUID();
  for(const [data,reason] of cases){
    value=data;const req=request({thread});const r=await b('/api/run',req,true);
    assert.equal(r.error,'INVALID_CARD');assert.equal(r.quota.reserved,0);assert.equal(r.quota.used,0);
    const rejected=store.all('SELECT * FROM card_rejections WHERE request_id=? ORDER BY round',req.request_id);
    assert.deepEqual(rejected.map(x=>[x.reason,x.retry]),[[reason,1],[reason,0]]);
    assert.doesNotMatch(JSON.stringify(rejected),/secret|private/);
    assert.equal((await b('/api/run',req)).status,'failed');
  }
  assert.equal(calls,cases.length*2);assert.equal(store.get('SELECT count(*) n FROM post').n,0);
  value=base;assert.equal((await b('/api/run',request({thread}))).quota.used,1);
});

test('P0: CTA-only rejects unchanged labels and extra fields; child rewrite retains original constraints, not report attribution',async t=>{
  const calls=[];
  const {b,store}=await boot(t,{transport:async(_,req)=>{
    calls.push(JSON.parse(req.body));
    return response(['Focus on cedar.',undefined,{cta:' SHOP NOW '},{cta:'Explore',body:'replace'}, {cta:'Explore scents'},undefined][calls.length-1]);
  }});
  const initial=request();await b('/api/run',request({mode:'chat',thread:initial.thread,message:'Avoid discounts.'}));
  const a=(await b('/api/run',initial)).card;
  const edit=request({entry:'direct',parent_id:a.id,scope:'cta'});
  assert.equal((await b('/api/run',edit)).error,'INVALID_CARD');
  assert.deepEqual(store.all('SELECT reason FROM card_rejections ORDER BY round').map(x=>x.reason),['UNCHANGED_CTA','EXTRA_FIELD']);
  const c=(await b('/api/run',{...edit,request_id:randomUUID()})).card;
  assert.equal(c.body,a.body);assert.equal(c.headline,a.headline);assert.notEqual(c.link,a.link);
  const d=await b('/api/run',request({entry:'direct',parent_id:c.id}));
  assert.equal(d.card.report,null);assert.equal(d.quota.used,3);assert.match(JSON.stringify(calls.at(-1).messages),/Avoid discounts/);
});

test('P1: candle scent choice agrees across catalog, product tool and tracked landing page',async t=>{
  const {b,store,base}=await boot(t);const w=await b('/api/workspace');
  const {toolsFor}=await import('../tools.js');
  const [product]=toolsFor(store.db,w.merchant_id,'p1').get_product_details.execute({product_id:'p1'});
  assert.match(product.notes,/choose a scent/);assert.equal(w.products[0].notes,product.notes);
  const {card}=await b('/api/run',request());const dest=await fetch(base+card.short_path);
  assert.equal(dest.url,base+'/products/p1');assert.ok((await dest.text()).includes(product.notes));
});

test('P1: verbose consultations stop at a complete sentence, SSE and restored answer match',async t=>{
  const opening='Start with a warm evening ritual. Buyers like the soft cedar.';
  const {b}=await boot(t,{transport:async()=>response(opening+' '+'extra '.repeat(60)+'detail.')});
  const r=await b('/api/run',request({mode:'chat'}),true);
  assert.equal(r.answer.trim(),opening);
  assert.equal(r.frames.filter(f=>f.name==='assistant.delta').map(f=>f.data.text).join(''),r.answer);
  assert.equal((await b('/api/run?id='+r.request_id)).answer,r.answer);
});
