import {check,identifier,text} from './validation.js';
import {reporting} from './reports.js';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { setupLedger, ledger, atomic } from './ledger.js';
import { localPolicy } from './policy.js';

export const uid = () => randomUUID();
export const token = (bytes=24) => randomBytes(bytes).toString('base64url');
export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const samples = [
  ['p1','Amber & Cedar',32,'Soy candle with amber and cedar notes. Customers can choose a scent on the product page.',['Soft woody scent for quiet evenings.','I liked the subtle cedar.'],'Soy candle','Help people pick a scent'],
  ['p2','Fig Leaf Mist',28,'Room spray with fresh fig leaf notes',['Fresh and green, just right in the kitchen.'],'Room fragrance','Introduce the fig scent'],
  ['p3','Indigo Cup',36,'Hand-glazed stoneware with an indigo finish',['I love the blue glaze with my morning coffee.'],'Stoneware','Show the handmade finish']
];
export function openStore(file, { now=Date.now, policy=localPolicy }={}) {
  const db=new DatabaseSync(file,{timeout:5000});
  db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  setupLedger(db);
  // Upgrade E-02 databases without dropping merchants, messages or credit records.
  for(const [table,column,type] of [['shop','name',"TEXT NOT NULL DEFAULT 'Sample shop'"],
    ['post','confirmation_order','INTEGER'],['post','scope',"TEXT DEFAULT 'story'"],['tool_calls','summary','TEXT']]) {
    if(!db.prepare(`PRAGMA table_info(${table})`).all().some(row=>row.name===column))
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
  const get=(sql,...args)=>db.prepare(sql).get(...args);
  const all=(sql,...args)=>db.prepare(sql).all(...args);
  const run=(sql,...args)=>db.prepare(sql).run(...args);
  // Update only the original sample catalog entry in existing local workspaces.
  run("UPDATE product SET notes=? WHERE id='p1' AND name='Amber & Cedar' AND notes=? AND shop IN (SELECT id FROM shop WHERE is_test=1)",
    samples[0][3],'Soy candle with amber and cedar notes');
  const tx=fn=>atomic(db,fn);
  const merchant=shop=>get('SELECT * FROM shop WHERE id=?',shop);
  // Only business timestamps can be advanced. Request leases, model timeouts and usage use wall time.
  const clock=shop=>now()+(get('SELECT days FROM demo_clock WHERE shop=?',shop)?.days??0)*86400000;
  function event(shop,name,props,forceTest=false) {
    const test=shop ? merchant(shop).is_test : policy.test;
    run('INSERT INTO events VALUES(?,?,?,?,?,?,?)',uid(),name,shop?clock(shop):now(),'web',shop,+!!(test||forceTest),JSON.stringify(props));
  }
  function session(cookie,params) {
    const existing=cookie && get('SELECT * FROM visitor WHERE session=?',cookie);
    if (existing) return existing;
    const touch={};
    for(const key of ['utm_source','utm_medium','utm_campaign','utm_term','utm_content','ttclid']) {
      const value=params.get(key);
      if (value) touch[key]=value.slice(0,256);
    }
    const id=token();
    run('INSERT INTO visitor(session,anonymous_id,first_touch,created) VALUES(?,?,?,?)',id,uid(),JSON.stringify(touch),now());
    return get('SELECT * FROM visitor WHERE session=?',id);
  }
  function signup(v,name,{seed=false}={}) {
    return tx(()=>{
      const current=get('SELECT * FROM visitor WHERE session=?',v.session);
      if (current.merchant) return current.merchant;
      const shop=uid();
      const label=text(name,80);
      const demo=!!get('SELECT 1 FROM demo_session WHERE active=?',v.session);
      run('INSERT INTO shop(id,registered,attribution,is_test,name) VALUES(?,?,?,?,?)',shop,now(),current.first_touch,+(seed||demo||policy.test),label);
      run('UPDATE visitor SET merchant=? WHERE session=?',shop,current.session);
      for(const [id,name,price,notes,reviews] of samples) {
        run('INSERT INTO product VALUES(?,?,?,?,?)',shop,id,name,price,notes);
        for (const body of reviews) run('INSERT INTO review VALUES(?,?,?)',shop,id,body);
      }
      if(!seed) event(shop,'signup_completed',{anonymous_id:current.anonymous_id,...JSON.parse(current.first_touch)});
      return shop;
    });
  }
  function terminal(row) {
    const {shop,request_id,status,post_id}=row;
    const context=get('SELECT parent,report FROM runs WHERE shop=? AND id=?',shop,request_id);
    run('UPDATE runs SET status=?,finished=? WHERE shop=? AND id=?',status,now(),shop,request_id);
    const result=status==='succeeded'?'success':status==='blocked'?'blocked':'failed';
    event(shop,'generation_finished',{request_id,result,post_id,parent_post_id:context.parent,report_view_id:context.report});
  }
  const book=ledger(db,{now,onTerminal:terminal});
  function recoverTasks(shop) {
    book.recoverShop(shop);
    run("UPDATE runs SET status='failed',error='INTERRUPTED',finished=? WHERE shop=? AND mode='chat' AND status='running' AND created<=?",now(),shop,now()-90000);
  }
  function quota(shop) {
    recoverTasks(shop);
    const at=clock(shop),plan=merchant(shop).plan,period=policy.month(at),limit=policy.limit(plan);
    const {used,reserved}=get(`SELECT count(*) FILTER(WHERE status='succeeded') used,
      count(*) FILTER(WHERE status='reserved') reserved FROM generation_requests WHERE shop=? AND period=?`,shop,period);
    const sample_used=get('SELECT count(*) n FROM sample_history WHERE shop=? AND period=?',shop,period).n+
      (get('SELECT opening FROM demo_clock WHERE shop=? AND period=?',shop,period)?.opening??0);
    return {plan,period,reset_at:policy.resetAt(at),limit,used:used+sample_used,sample_used,reserved,left:Math.max(0,limit-used-sample_used-reserved)};
  }
  function card(shop,id) {
    const row=get('SELECT * FROM post WHERE shop=? AND id=?',shop,id);
    check(row,'POST_NOT_FOUND',404);
    const {shop:_,...post}=row;
    const meta=get(`SELECT c.goal,p.name,(SELECT headline FROM post first WHERE first.shop=c.shop AND first.campaign=c.id AND version=1) first_title FROM campaign c JOIN product p ON c.shop=p.shop AND c.product=p.id
      WHERE c.shop=? AND c.id=?`,shop,post.campaign);
    const sample_history=!!get('SELECT 1 FROM sample_history WHERE post_id=?',id);
    return {...post,sample_history,short_path:'/r/'+post.link,campaign_name:meta.goal.length>44?meta.first_title:meta.goal,product_name:meta.name,
      asset_ref:post.product,product_path:'/products/'+post.product};
  }
  function publish(shop,id) {
    return tx(()=>{
      const post=card(shop,id);
      if (!post.confirmed) {
        run('UPDATE post SET confirmed=1,confirmedAt=?,confirmation_order=(SELECT coalesce(max(confirmation_order),0)+1 FROM post) WHERE shop=? AND id=?',clock(shop),shop,id);
        event(shop,'publish_confirmed',{post_id:id,link_id:post.link,campaign_id:post.campaign});
      }
      return card(shop,id);
    });
  }
  function click(link,client) {
    return tx(()=>{
      const p=get('SELECT shop,id,product,confirmedAt FROM post WHERE link=?',link);
      check(p,'LINK_NOT_FOUND',404);
      const at=clock(p.shop), fingerprint=digest([link,client.address,client.agent]);
      const recent=get(`SELECT 1 FROM click WHERE shop=? AND post=? AND fingerprint=? AND valid=1 AND test=0 AND at>=? AND at>?`,
        p.shop,p.id,fingerprint,p.confirmedAt,at-policy.windowMs);
      const preview=client.preview || /bot\b|crawler|spider|facebookexternalhit|preview|slackbot|whatsapp/i.test(client.agent);
      const reason=client.test?'test':preview?'preview':p.confirmedAt==null?'unpublished':recent?'duplicate':null;
      run('INSERT INTO click VALUES(?,?,?,?,?,?,?,?)',uid(),p.shop,p.id,at,fingerprint,+!reason,+client.test,reason);
      event(p.shop,'short_link_clicked',{link_id:link,post_id:p.id,is_valid:!reason,reason},client.test);
      return '/products/'+p.product;
    });
  }
  function exposure(shop,kind,props) {
    const id=uid();
    run('INSERT INTO exposure(id,shop,kind,props) VALUES(?,?,?,?)',id,shop,kind,JSON.stringify(props));
    return id;
  }
  const {report,snapshot}=reporting({get,card,now:clock,merchant,exposure});
  const closed=(shop,kind,ref)=>!!get('SELECT 1 FROM closed_context WHERE shop=? AND kind=? AND ref=?',shop,kind,ref);
  function closeContext(shop,{thread,report_view_id}) {
    return tx(()=>{
      check(thread!=null || report_view_id!=null);
      const close=(kind,ref)=>run('INSERT OR IGNORE INTO closed_context VALUES(?,?,?,?)',shop,kind,ref,now());
      if(thread!=null) {
        identifier(thread);
        check(!get("SELECT 1 FROM runs WHERE shop=? AND thread=? AND status='running'",shop,thread),'THREAD_BUSY',409);
        const last=get('SELECT report FROM runs WHERE shop=? AND thread=? ORDER BY rowid DESC LIMIT 1',shop,thread);
        if(last?.report) {
          check(!report_view_id || report_view_id===last.report,'BAD_ORIGIN',409);
          report_view_id=last.report;
        }
        close('thread',thread);
      }
      if(report_view_id!=null) {
        const id=identifier(report_view_id);
        check(get("SELECT 1 FROM exposure WHERE shop=? AND id=? AND kind='report_viewed'",shop,id),'INVALID_VIEW',404);
        check(!get("SELECT 1 FROM runs WHERE shop=? AND report=? AND status='running'",shop,id),'REPORT_BUSY',409);
        close('report',id);
      }
      return {closed:true};
    });
  }
  function workspace(shop) {
    const q=quota(shop);
    const user=merchant(shop);
    const posts=all('SELECT id FROM post WHERE shop=? ORDER BY created DESC,rowid DESC',shop).map(p=>{
      const post=card(shop,p.id);
      if(post.confirmed) post.valid_clicks=get(`SELECT count(*) n FROM click WHERE shop=? AND post=? AND valid=1 AND test=0 AND at BETWEEN ? AND ?`,shop,p.id,post.confirmedAt,clock(shop)).n;
      return post;
    });
    const pending=posts.find(p=>!p.confirmed);
    const latest=get('SELECT id FROM post WHERE shop=? AND confirmed=1 ORDER BY confirmedAt DESC,confirmation_order DESC LIMIT 1',shop);
    const recent=all('SELECT id,thread,mode,status,created,campaign,parent,report FROM runs WHERE shop=? ORDER BY rowid DESC LIMIT 30',shop);
    const active=get("SELECT * FROM runs WHERE shop=? ORDER BY (status='running') DESC,rowid DESC LIMIT 1",shop);
    const consumed=active?.report && posts.some(p=>p.report===active.report);
    const resume=active && !consumed && !closed(shop,'thread',active.thread) && !(active.report && closed(shop,'report',active.report)) &&
      (active.status!=='succeeded' || active.mode==='chat')
      ? {kind:'task',request_id:active.id,thread:active.thread}
      : pending ? {kind:'unpublished',post_id:pending.id}
      : latest ? {kind:'report',post_id:latest.id} : {kind:'choose_product'};
    const campaigns=all(`SELECT c.id,c.product,c.goal,c.created,
      (SELECT p.id FROM post p WHERE p.shop=c.shop AND p.campaign=c.id AND p.confirmed=1
       ORDER BY confirmedAt DESC,confirmation_order DESC LIMIT 1) latest_confirmed_id
      FROM campaign c WHERE c.shop=? ORDER BY c.created DESC,c.rowid DESC`,shop);
    return {merchant_id:shop,name:user.name,is_test:!!user.is_test,quota:q,posts,campaigns,recent,resume,
      products:all("SELECT id,name,price_usd,notes,id asset_ref,'/products/'||id product_path FROM product WHERE shop=? ORDER BY id",shop).map(p=>{
        const meta=samples.find(s=>s[0]===p.id);
        return {...p,category:meta[5],goal:meta[6],reviews:all('SELECT body FROM review WHERE shop=? AND product=?',shop,p.id).map(r=>r.body)};
      })};
  }
  function visible(v,body) {
    return tx(()=>{
      check(body.visible===true,'VISIBILITY_REQUIRED');
      const shop=v.merchant;
      if(body.name==='landing_viewed') {
        check(!shop,'ALREADY_REGISTERED',409);
        const changed=run('UPDATE visitor SET landed=? WHERE session=? AND landed IS NULL',now(),v.session).changes;
        if(changed) event(shop,body.name,{anonymous_id:v.anonymous_id,...JSON.parse(v.first_touch)},
          !!get('SELECT 1 FROM demo_session WHERE active=?',v.session));
        return {recorded:!!changed};
      }
      check(shop,'SIGNUP_REQUIRED',401);
      const id=identifier(body.view_token);
      const item=get('SELECT * FROM exposure WHERE shop=? AND id=? AND kind=?',shop,id,identifier(body.name));
      check(item,'INVALID_VIEW',404);
      if(item.kind==='report_viewed') check(!closed(shop,'report',id),'BAD_ORIGIN',409);
      const props=JSON.parse(item.props);
      if (item.kind==='report_viewed') props.report_view_id=id;
      if (item.visibleAt===null) {
        run('UPDATE exposure SET visibleAt=? WHERE id=?',clock(shop),id);
        event(shop,item.kind,props);
      }
      return {recorded:item.visibleAt===null,...props};
    });
  }
  function paywall(shop,reason,{request_id=null,campaigns=null}) {
    return tx(()=>{
      const q=quota(shop);
      check(q.plan==='Free' && (reason==='cross_campaign' || (reason==='quota' && q.used>=q.limit)),'WALL_NOT_APPLICABLE',409);
      const props={reason,quota_left:q.left};
      const view_token=exposure(shop,'paywall_viewed',props);
      run('INSERT INTO wall_action VALUES(?,?,?,?)',view_token,shop,request_id,campaigns && JSON.stringify(campaigns));
      return {...props,view_token};
    });
  }
  function payment(shop,txid,wallToken) {
    return tx(()=>{
      const user=merchant(shop);
      check(user.is_test,'DEMO_ONLY',403);
      let next={action:'refresh_workspace'};
      if(wallToken!=null) {
        const wall=get('SELECT * FROM wall_action WHERE shop=? AND token=?',shop,identifier(wallToken));
        check(wall,'INVALID_VIEW',404);
        next=wall.campaigns ? {action:'load_comparison',campaign_ids:JSON.parse(wall.campaigns)}
          : {action:'await_authorization',request_id:wall.request_id};
      }
      const previous=get("SELECT shop FROM payment WHERE provider='demo' AND transaction_id=?",txid);
      if(previous) check(previous.shop===shop,'TX_CONFLICT',409);
      else {
        check(user.plan==='Free','ALREADY_PRO',409);
        const at=clock(shop), end=new Date(at);
        const day=end.getUTCDate(); end.setUTCMonth(end.getUTCMonth()+2,0);end.setUTCDate(Math.min(day,end.getUTCDate()));
        const sub=uid();
        run(`INSERT INTO payment VALUES('demo',?,?,?,1,?,19,'USD',?,?,1,NULL)`,txid,shop,sub,+end,at,user.attribution);
        run("UPDATE shop SET plan='Pro' WHERE id=?",shop);
        event(shop,'payment_succeeded',{provider:'demo',transaction_id:txid,subscription_id:sub,period_no:1,
          period_end:+end,amount:19,currency:'USD',...JSON.parse(user.attribution)},true);
      }
      return {simulated:true,charged:false,quota:quota(shop),next};
    });
  }
  return {db,now,clock,tx,run,get,all,book,session,signup,quota,card,publish,click,workspace,snapshot,report,visible,paywall,payment,closed,closeContext,recoverTasks,
    productPage:id=>samples.find(p=>p[0]===id)?.slice(1,4),
    recover:()=>tx(()=>{
      for(const {shop} of all("SELECT DISTINCT shop FROM generation_requests WHERE status='reserved' AND deadline<=?",now())) book.recoverShop(shop);
      run("UPDATE runs SET status='failed',error='INTERRUPTED',finished=? WHERE mode='chat' AND status='running' AND created<=?",now(),now()-90000);
    })};
}
