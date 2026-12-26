import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startHarness,request} from '../http-harness.js';

async function setup(t,scene){
  const h=await startHarness({now:()=>Date.UTC(2026,11,31,18)});
  t.after(()=>h.close());
  const b=h.browser();await b('/api/session');
  const original=await b('/api/signup',{name:'Original'});
  assert.equal((await b('/api/demo',{action:'next_day'})).http,403);
  await b('/api/demo',{action:'open',scene});
  return {...h,b,original,w:await b('/api/workspace')};
}

test('D3 demo clock: next day crosses UTC month only for the active shop; leases do not advance',async t=>{
  const {b,w,original,store}=await setup(t,'pro_limit');
  assert.equal(w.quota.used,100);assert.equal(w.quota.left,0);
  const blocked=await b('/api/run',request());assert.equal(blocked.next,'wait_for_reset');assert.equal(blocked.wall,undefined);
  const now=store.now();
  await b('/api/demo',{action:'next_day'});
  const q=(await b('/api/workspace')).quota;
  assert.equal(q.period,'2027-01');assert.equal(q.left,100);assert.equal(store.now(),now);
  await b('/api/demo',{action:'exit'});
  assert.deepEqual(await b('/api/workspace'),original);
});

test('D3 only the selected sample post changes; refresh preserves origin; later clicks excluded from comparison',async t=>{
  const {b,w,store}=await setup(t,'pro');
  const [a,other]=w.posts,load=(id,resume_view_id)=>b('/api/report',{post_ids:[id],resume_view_id});
  const view=await load(a.id);
  const ack=async token=>b('/api/visible',{name:'report_viewed',visible:true,view_token:token});
  assert.equal((await ack(view.view_token)).recorded,true);
  assert.equal((await load(other.id,view.view_token)).error,'BAD_ORIGIN');
  await b('/api/demo',{action:'next_day'});await b('/api/demo',{action:'click',post_id:a.id});
  const refreshed=await load(a.id,view.view_token);
  assert.equal(refreshed.rows[0].valid_clicks,a.valid_clicks+1);
  assert.equal((await ack(refreshed.view_token)).recorded,false);
  const pair=await b('/api/report',{campaign_ids:[a.campaign,other.campaign]});
  assert.deepEqual(pair.rows.map(r=>r.valid_clicks),[a.valid_clicks,other.valid_clicks]);
  assert.equal(store.get("SELECT count(*) n FROM events WHERE name='short_link_clicked'").n,0);
  await b('/api/context/close',{report_view_id:view.view_token});
  assert.equal((await load(a.id,view.view_token)).error,'BAD_ORIGIN');
});

test('D3 static browser entry serves only allowlisted assets; no registration or landing event on prefetch',async t=>{
  const h=await startHarness();t.after(()=>h.close());
  const res=await fetch(h.base+'/?utm_source=email',{headers:{accept:'text/html'}});
  assert.match(res.headers.get('content-type'),/text\/html/);assert.match(await res.text(),/\/views.js/);
  for(const path of ['/app.js','/views.js','/lumi.css','/p1.webp','/p2.webp','/p3.webp'])assert.equal((await fetch(h.base+path)).status,200);
  assert.equal(h.store.get('SELECT count(*) n FROM events').n,0);
});
