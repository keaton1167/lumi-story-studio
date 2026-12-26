'use strict';
// In-memory UI state. Credits, histories, events, reports and run outcomes come from SQLite.
const uuid=()=>crypto.randomUUID(),photos=['/p1.webp','/p2.webp','/p3.webp'];
let products=[],state={},job=null,chatBusy=false,toastTimer,busy=false,wall=null,receipt=null;
const current=()=>getPost(state.selected),getPost=id=>state.posts.find(p=>p.id===id),item=()=>products[state.product];
const left=()=>state.quota.left,total=()=>state.quota.limit,resetAt=()=>date(state.quota.reset_at);
const duration=h=>h<1/60?'under 1m':h<1?`${Math.floor(h*60)}m`:`${Math.floor(h)}h`;
const activeCampaigns=()=>state.campaigns.map(c=>state.posts.filter(p=>p.campaign===c.id));
const latestPosted=g=>getPost(state.campaigns.find(c=>c.id===g[0].campaign)?.latest_confirmed_id);
function observed(p){
  const data=state.page==='campaigns'&&state.compare?state.comparison:state.report;
  const r=data?.rows.find(r=>r.post_id===p.id);
  return {hours:r?.observed_ms/3600000,mature:r?.full_window,clicks:r?.valid_clicks,all:r?.valid_clicks??p.valid_clicks};
}
function workspace(w){
  products=w.products.map(p=>({...p,price:p.price_usd}));
  Object.assign(state,{shop:w.name,quota:w.quota,plan:w.quota.plan,demo:w.demo,campaigns:w.campaigns,resume:w.resume,
    posts:w.posts.map(p=>({...p,product:products.findIndex(x=>x.id===p.product),title:p.headline,kind:p.scope,
      campaignTitle:p.campaign_name,posted:p.confirmedAt,short:new URL(p.short_path,location.origin).href}))});
}
function reset(page,p,product=0){
  Object.assign(state,{page,selected:p?.id,product:p?.product??product,thread:uuid(),messages:[],draft:'',drawer:page==='edit',
    report:null,viewId:null,viewError:false,priorView:null,error:null,compare:false,compareError:false,picks:[],original:false,savedCopy:null,
    lastTask:null,missingRun:false,deliveryTools:[],failedTools:[],previous:null});
  job=null;chatBusy=false;
}
async function api(path,data,onFrame){
  const headers={Accept:onFrame?'text/event-stream':'application/json'};
  if(state.context) headers['X-Lumi-Context']=state.context;
  if(data) headers['Content-Type']='application/json';
  const res=await fetch('/api/'+path,{headers,method:data?'POST':'GET',body:JSON.stringify(data),signal:AbortSignal.timeout(onFrame?75000:12000)});
  if(res.headers.get('content-type')?.includes('text/event-stream')){
    let buffer='';
    for await(const piece of res.body.pipeThrough(new TextDecoderStream())){
      buffer+=piece;
      const frames=buffer.split('\n\n');buffer=frames.pop();
      for(const frame of frames){
        const [name,line]=frame.split('\n'),event=name.slice(7),payload=JSON.parse(line.slice(6));
        if(event==='run.result') return payload;
        if(event==='run.unknown') throw Error('UNKNOWN');
        onFrame(event,payload);
      }
    }
    throw Error('UNKNOWN');
  }
  const result=await res.json();
  if(!res.ok) throw Object.assign(Error(result.error),{http:res.status,wall:result.wall});
  return result;
}
const sync=async()=>workspace(await api('workspace'));
const visible=new Map();
let observer;
function acknowledge(name,token){
  const key=token||state.context;
  if(!visible.has(key)) visible.set(key,api('visible',{name,view_token:token,visible:true}).catch(e=>{visible.delete(key);throw e;}));
  return visible.get(key);
}
function monitorVisibility(){
  observer?.disconnect();
  if(document.visibilityState!=='visible') return;
  const dialog=$('#modal').open;
  let el,name,token;
  if(dialog && wall && $('#billing-error')){el=$('#modal-title');name='paywall_viewed';token=wall.view_token;}
  else if(dialog) return;
  else if(state.page==='landing'){el=$('#signup');name='landing_viewed';}
  else if(state.page==='report'&&state.report&&!state.viewError&&!state.error&&!job){el=$('.panel .stat');name='report_viewed';token=state.report.view_token;}
  else if(state.page==='campaigns'&&state.compare&&state.comparison){el=$('.compare-grid');name='report_viewed';token=state.comparison.view_token;}
  if(!el) return;
  observer=new IntersectionObserver(entries=>{
    if(!el.isConnected||!entries.some(e=>e.isIntersecting&&e.intersectionRatio>0)||document.hidden||dialog!==$('#modal').open) return;
    acknowledge(name,token).then(r=>{if(token&&state.report?.view_token===token)state.viewId=r.report_view_id;}).catch(()=>toast('Could not confirm this view. Please reload.'));
  });observer.observe(el);
}
async function reportOrigin(){
  if(state.page!=='report') return null;
  if(state.viewId) return state.viewId;
  const token=state.report?.view_token;
  if(!token||!visible.has(token)) throw Error('VIEW_REQUIRED');
  return state.viewId=(await visible.get(token)).report_view_id;
}
async function loadReport(resume){
  state.viewError=false;state.report=null;state.viewId=null;state.priorView=resume;render();
  try{
    const data=await api('report',{post_ids:[state.selected],resume_view_id:resume});
    state.report=data;state.viewId=resume||null;current().valid_clicks=data.rows[0].valid_clicks;
  }catch{state.viewError=true;}
  render();
}
async function leave(){
  if(state.thread&&(state.messages.length||state.report||state.lastTask||state.priorView))
    await api('context/close',{thread:state.thread,report_view_id:state.report?.view_token||state.priorView});
}
async function openPost(id,direct=false){
  const p=getPost(id);if(!p)throw Error('POST_NOT_FOUND');
  await leave();reset(direct?'edit':p.posted?'report':'delivery',p);
  window.scrollTo(0,0);
  if(state.page==='report')await loadReport();else render();
}
function addTurn(run){
  if(run.mode!=='chat')return;
  state.messages.push({me:true,text:run.input.message});
  if(run.answer)state.messages.push({text:run.answer,tools:run.tools});
}
async function restore(lost){
  const r=state.resume;
  if(r.kind==='choose_product') {reset('home');render();return;}
  if(r.kind!=='task') {
    const post=getPost(r.post_id);
    reset(post.posted?'report':'delivery',post);
    if(post.posted)await loadReport(lost?.parent_id===post.id?lost.report_view_id:undefined);else render();
    return;
  }
  const run=await api('run?id='+r.request_id),input=run.input;
  const parent=getPost(input.parent_id);
  reset(({new:'create',direct:'edit',report:'report'})[input.entry],parent,products.findIndex(p=>p.id===input.product_id));
  state.thread=input.thread;state.lastTask=input;
  const turns=await api('thread?id='+input.thread);
  turns.filter(t=>t.status==='succeeded'||t.request_id===run.request_id).forEach(addTurn);
  if(run.card)return applyResult(run,true);
  if(input.entry==='report'){
    state.drawer=state.messages.length>0;
    if(run.status==='running')state.error='unknown';
    await loadReport(input.report_view_id);
    if(state.viewError&&!state.error)return;
  }
  if(run.status==='succeeded'&&run.answer){render();return;}
  await applyResult(run,true);
}
function updateQuota(q){state.quota=q;state.plan=q.plan;}
function showWall(data){wall=data;receipt=uuid();paywall(data.reason);monitorVisibility();}
async function applyResult(run,restoring=false){
  job=null;chatBusy=false;state.error=null;updateQuota(run.quota);
  if(run.status==='running'){
    state.error='unknown';render();toast('Still working. Check this request again.');return;
  }
  if(run.card){
    try{await sync();}catch{state.error='unknown';render();return;}
    reset('delivery',getPost(run.card.id));state.deliveryTools=run.tools;render();window.scrollTo(0,0);return;
  }
  if(run.status==='succeeded'){
    if(!restoring){if(state.messages.at(-1)?.me)state.messages.push({});const answer=state.messages.at(-1);Object.assign(answer,{text:run.answer,tools:run.tools});}
    render();
    const latest=[...document.querySelectorAll('.thread .guide .message')].at(-1);
    if(latest) {
      const top=latest.getBoundingClientRect().top;
      if(top<0 || top>innerHeight-64)latest.scrollIntoView({block:'start'});
    }
    return;
  }
  if(run.status==='blocked'){
    render();
    if(run.wall)showWall(run.wall);
    else if(run.next==='wait_for_reset')paywall('quota');
    else toast(run.next==='await_authorization'?'Ready when you are. Confirm to create.':'Credits are reserved. Refresh after the current task finishes.');
    return;
  }
  state.code=run.error;state.error='failed';state.failedTools=run.tools;render();
}
async function invoke(input){
  state.lastTask=input;state.error=null;state.missingRun=false;
  const chat=input.mode==='chat',answer={text:'',tools:[]};
  if(chat){chatBusy=true;state.draft='';state.messages.push({me:true,text:input.message},answer);}
  else job={input,fields:{},tools:[],started:false};
  render();
  const draw=()=>{if(job||chatBusy)render();};
  let frame;
  try{
    const result=await api('run',input,(event,data)=>{
      if(event==='run.started'){updateQuota(data.quota);if(job)job.started=true;}
      if(event==='draft.reset')job.fields={};
      if(event==='draft.field')job.fields[data.field]=data.text;
      if(event==='assistant.delta')answer.text+=data.text;
      if(event.startsWith('tool.'))(chat?answer:job).tools.push({...data,phase:event});
      if(!frame)frame=requestAnimationFrame(()=>{frame=null;draw();});
    });
    await applyResult(result);
  }catch(e){
    job=null;chatBusy=false;
    if(e.http&&e.http<500){
      if(chat){state.messages.splice(-2);state.draft=input.message;}
      if(e.message==='BAD_ORIGIN')state.viewError=true;
      render();if(e.wall)showWall(e.wall);else warn(e);
    }else{state.error='unknown';render();}
  }finally{cancelAnimationFrame(frame);}
}
async function submit(mode,scope='story',preset){
  const v=current();
  if(preset && state.draft.trim()){
    toast('Send or clear your message before choosing a suggestion.');$('#ask')?.focus();return;
  }
  if(mode==='deliver'&&state.draft.trim()){
    if(v)state.drawer=true;render(true);$('#ask')?.scrollIntoView({block:'center'});toast('Send or clear your unsent message first.');return;
  }
  // The consultation is already persisted on this thread. The click is a new task, not another question.
  const message=mode==='chat'?(preset||state.draft).trim():scope==='cta'?'Rewrite only the link sticker using our discussion.':
    v?'Rewrite the full Story using our discussion.':state.messages.some(m=>m.me)?'Create the Story using our discussion.':'';
  if(!message){toast('Tell Lumi what you want people to do.');return;}
  const origin=await reportOrigin();
  await invoke({request_id:uuid(),thread:state.thread,mode,scope,entry:origin?'report':v?'direct':'new',
    product_id:item().id,parent_id:v?.id,report_view_id:origin,message,confirm_credit:mode==='deliver'});
}
async function compare(){
  if(state.picks.length!==2)return;
  state.compareError=false;
  try{state.comparison=await api('report',{campaign_ids:state.picks});state.compare=true;render();window.scrollTo(0,0);}
  catch(e){if(e.wall)showWall(e.wall);else{state.compareError=true;render();}}
}
async function upgrade(fail){
  const warning=$('#billing-error');
  try{
    const r=await api('demo-payment',{simulate:true,transaction_id:receipt,wall_token:wall.view_token,fail});
    updateQuota(r.quota);closeModal();render();
    if(r.next.action==='load_comparison'){state.picks=r.next.campaign_ids;await compare();}
    toast(`Demo Pro enabled · No charge. ${left()} credits left.`);
  }catch(e){warning.hidden=false;warning.textContent=e.message==='DEMO_PAYMENT_FAILURE'?'Demo payment failed. Your plan hasn’t changed. Try again or go back.':'Payment status unknown. Retry to check this transaction.';warning.scrollIntoView({block:'nearest'});}
}
function warn(e){
  const text={VIEW_REQUIRED:'View the full report before rewriting.',BAD_ORIGIN:'Please reopen the original report.',CONTEXT_CHANGED:'Workspace changed. Reload this tab.',THREAD_BUSY:'A request is still running.',RUN_NOT_FOUND:'Request not found. Check the workspace before trying again.',SESSION_REQUIRED:'Session expired. Reload this tab.'};
  toast(text[e.message]||'Could not complete this action. Check your connection and try again.');
}
async function start(goCampaigns=false){
  clearTimeout(toastTimer);$('#toast').textContent='';
  state={posts:[],page:'landing'};visible.clear();reset('landing');
  const s=await api('session'+location.search);
  Object.assign(state,{context:s.context_id,demo:s.demo,configured:s.model_configured});
  if(!s.signed_in){products=[];render();return;}
  await sync();
  if(goCampaigns){reset('campaigns');render();return;}
  await restore();
}
async function handle(raw){
  const [action,arg,id]=raw.split(':'),v=current();
  if(action==='close'){closeModal();return;}
  if(action==='zoom'){modal('Story preview',storyImage(previewData(),true)+'<small>Layout example only. Use your photo in Instagram.</small>');return;}
  if(action==='photo'||action==='withCopy'){state.original=action==='photo';render();return;}
  if(busy)return;
  if(state.error==='unknown'&&action!=='recover'&&action!=='reloadWorkspace'){toast('Check the original request first.');return;}
  busy=true;
  try{
    switch(action){
      case 'demo':demo();break;
      case 'plan':plan();break;
      case 'scene':case 'exit':case 'reset':{
        const scene=arg||state.demo?.scene;
        await api('demo',{action:action==='scene'?'open':action,scene});closeModal();
        await start(action!=='exit'&&['returning','pro'].includes(scene));break;
      }
      case 'metrics':state.metrics=await api('demo/metrics?sample=1');closeModal();if(state.page!=='internal')state.before=state.page;state.page='internal';render();break;
      case 'return':if(state.before){state.page=state.before;state.before=null;render();}window.scrollTo(0,0);break;
      case 'studio':
        if(['home','campaigns'].includes(state.page)&&state.previous){state.page=state.previous;state.previous=null;state.compare=false;render();}
        else if(['home','campaigns'].includes(state.page))await restore();
        window.scrollTo(0,0);break;
      case 'home':case 'campaigns':
        if(action==='campaigns')await sync();
        if(!['home','campaigns'].includes(state.page))state.previous=state.page;
        state.page=action;state.compare=false;state.compareError=false;render();
        if(action==='home')window.scrollTo(0,0);
        break;
      case 'new':await leave();await sync();reset('home');render();break;
      case 'select':if(state.previous)await leave();reset('create',null,Number(arg));render();break;
      case 'open':case 'rewrite':await openPost(arg,action==='rewrite');break;
      case 'inspect':inspect(getPost(arg));break;
      case 'source':source(arg);break;
      case 'drawer':if(state.page!=='edit'){state.drawer=!state.drawer;render();$('.drawer')?.scrollIntoView({block:'nearest'});break;}
      case 'backEdit':await leave();if(v.posted)reset('campaigns');else reset('delivery',v);render();break;
      case 'prompt':case 'send':await submit('chat','story',arg&&({goal:item().goal+'. Keep it relaxed. No discounts.',gift:'Suggest a gift. Keep the tone warm and simple.',clicks:`Did “${v?.cta}” cost me clicks?`,reviews:'What do shoppers mention in reviews?'})[arg]);break;
      case 'full':modal('Rewrite the full Story?',`<p>Lumi can change the headline, body and link sticker. Version ${v.version} will stay available with its own link.</p>${btn('confirmFull','Rewrite full Story · 1 credit','btn primary','arrow')}${btn('close','Keep editing','quiet')}`);break;
      case 'confirmFull':closeModal();await submit('deliver');break;
      case 'generate':await submit('deliver',arg==='cta'?'cta':'story');break;
      case 'recover':{
        try{await applyResult(await api('run?id='+state.lastTask.request_id));}
        catch(e){
          if(e.http!==404||e.message!=='RUN_NOT_FOUND')throw e;
          state.missingRun=true;render();
        }
        break;
      }
      case 'reloadWorkspace':{
        // Only read server state. A missing request is not permission to submit a new one.
        const lost=state.lastTask;
        await sync();await restore(lost);
        if(lost?.mode==='chat' && !state.error && (state.thread===lost.thread ||
          (state.page==='home' && lost.entry==='new') || (state.page==='report' && state.viewId && state.viewId===lost.report_view_id))){
          if(state.page==='home')reset('create',null,products.findIndex(p=>p.id===lost.product_id));
          state.draft=lost.message;state.drawer=true;render(true);
        }
        break;
      }
      case 'retry':{
        const task=state.lastTask;
        if(task.mode==='chat')state.messages=state.messages.slice(0,state.messages.findLastIndex(m=>m.me));
        await invoke({...task,request_id:uuid(),confirm_credit:task.mode==='deliver'});break;
      }
      case 'dismissError':state.error=null;if(state.lastTask.mode==='chat'){state.draft=state.lastTask.message;state.messages=state.messages.slice(0,state.messages.findLastIndex(m=>m.me));state.drawer=true;}render(true);break;
      case 'copy':await copy(arg,id,raw);break;
      case 'posted':await api('publish',{post_id:v.id,confirmed:true});await sync();await openPost(v.id);toast('Marked as posted by you.');break;
      case 'reload':await loadReport(state.priorView);break;
      case 'refreshReport':await loadReport(await reportOrigin());break;
      case 'simulate':case 'nextDay':{
        const old=state.quota.period;
        const view=await reportOrigin();
        await api('demo',{action:action==='simulate'?'click':'next_day',post_id:v.id});await sync();await loadReport(view);
        toast(action==='simulate'?'One sample click added.':old===state.quota.period?'Demo clock advanced 24 hours.':'New UTC month. Demo credits reset.');break;
      }
      case 'compare':await compare();break;
      case 'backCompare':state.compare=false;state.compareError=false;render();break;
      case 'upgrade':case 'decline':await upgrade(action==='decline');break;
      case 'restart':await start();break;
    }
  }catch(e){warn(e);}finally{busy=false;}
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-act]');if(b&&!b.disabled)void handle(b.dataset.act);});
document.addEventListener('input',e=>{if(e.target.id==='ask')state.draft=e.target.value;});
document.addEventListener('keydown',e=>{
  if(e.target.id==='ask'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();void handle('send');}
});
document.addEventListener('change',e=>{
  if(!e.target.matches('.choose input')||busy)return;
  const id=e.target.value;state.picks=e.target.checked?[...new Set([...state.picks,id])].slice(0,2):state.picks.filter(i=>i!==id);
  render();$(`.choose input[value="${id}"]`)?.focus({preventScroll:true});
});
document.addEventListener('submit',async e=>{
  e.preventDefault();if(busy||e.target.id!=='signup')return;
  const name=e.target.shop.value.trim();if(!name){toast('Enter a store name.');return;}
  busy=true;
  try{await visible.get(state.context);workspace(await api('signup',{name}));reset('home');render();}catch(e){warn(e);}finally{busy=false;}
});
$('#modal').addEventListener('click',e=>{if(e.target===$('#modal'))closeModal();});
$('#modal').addEventListener('close',()=>{wall=null;monitorVisibility();});
document.addEventListener('visibilitychange',monitorVisibility);
start().catch(()=>{$('#root').innerHTML=`<main class="stack"><h1>Workspace unavailable</h1>${btn('restart','Reload workspace')}</main>`;});
