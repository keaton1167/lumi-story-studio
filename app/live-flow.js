// Opt-in real provider integration. Never included in npm test. Isolated in-memory shop.
import {envConfig} from './server.js';
import {startHarness,request} from './http-harness.js';
const config=envConfig();
if(!config.key?.trim() || new URL(config.base).origin!=='https://api.deepseek.com') {
  console.log('Live flow requires a configured DeepSeek account.');process.exit(2);
}
const {browser,store,base,close}=await startHarness({config});
const b=browser();
function expect(value,reason) {if(!value) throw Error(reason);}
async function invoke(input) {
  const start=performance.now();
  const r=await b('/api/run',input,true);
  console.log({mode:input.mode,entry:input.entry??'new',status:r.status,error:r.error,
    tools:r.frames?.filter(f=>f.name==='tool.completed').map(f=>f.data.name),
    deltas:r.frames?.filter(f=>['draft.progress','assistant.delta'].includes(f.name)).length,
    used:r.quota?.used,elapsedMs:Math.round(performance.now()-start)});
  expect(r.status==='succeeded','RUN_NOT_SUCCESSFUL');
  expect(r.tools.every(t=>t.phase!=='tool.completed'||t.summary?.source),'TOOL_SUMMARY_MISSING');
  if(input.mode==='deliver') {
    const drafts=r.frames.slice(r.frames.findLastIndex(f=>f.name==='draft.reset')+1).filter(f=>f.name==='draft.field');
    expect(drafts.length===(input.scope==='cta'?1:3),'DRAFT_FIELDS_MISSING');
    expect(drafts.every(f=>f.data.text===r.card[f.data.field]),'DRAFT_MISMATCH');
  }
  return r;
}
try {
  await b('/?utm_source=ig&utm_campaign=synthetic');
  await b('/api/visible',{name:'landing_viewed',visible:true});
  await b('/api/signup',{name:'Studio test'});
  const first=request({message:'Now write a short Story using the real notes and feedback, understated style, with CTA exactly Learn more.'});
  const chat=await invoke(request({thread:first.thread,mode:'chat',confirm_credit:false,
    message:'Check the product price, scent notes and customer reviews. What did buyers like about this candle? Our internal campaign nickname is Copper Moon. Do not draft yet.'}));
  expect(chat.quota.used===0 && chat.answer?.includes('32'),'BAD_CONSULTATION');
  const recall=await invoke(request({thread:first.thread,mode:'chat',confirm_credit:false,
    message:'What internal campaign nickname did I just give you? Answer in a short sentence, no draft.'}));
  expect(recall.quota.used===0 && /copper moon/i.test(recall.answer),'CONTEXT_NOT_RECALLED');
  for(const response of [chat,recall]) {
    const pieces=response.frames.filter(f=>f.name==='assistant.delta');
    expect(pieces.length>0 && pieces.map(f=>f.data.text).join('').trim()===response.answer.trim(),'BAD_TEXT_STREAM');
  }
  console.log('PASS: same-thread recall, streamed text reconstructed and no consultation debit.');
  const a=(await invoke(first)).card;
  expect(a?.link && a.cta==='Learn more','BAD_INITIAL_CARD');
  await b('/api/publish',{confirmed:true,post_id:a.id});
  const dest=await fetch(base+a.short_path);
  expect(dest.redirected && dest.url===base+'/products/p1','REDIRECT_FAILED');
  const report=await b('/api/report',{post_ids:[a.id]});
  expect(report.rows[0].valid_clicks===1,'WRONG_CLICKS');
  const view=await b('/api/visible',{name:'report_viewed',view_token:report.view_token,visible:true});
  const context={thread:first.thread,entry:'report',parent_id:a.id,report_view_id:view.report_view_id};
  const review=await invoke(request({...context,mode:'chat',confirm_credit:false,
    message:'Check the stored published version and its current tracked performance. What was the exact CTA and how many valid clicks did it receive? Do not write a new Story.'}));
  expect(review.quota.used===1 && /learn more/i.test(review.answer),'BAD_REVIEW');
  const edit=request({...context,scope:'cta',message:'Change only the CTA to invite shoppers to explore the scent. Keep it short.'});
  const revised=await invoke(edit), c=revised.card;
  expect(c.cta!==a.cta && c.headline===a.headline && c.body===a.body && c.link!==a.link && c.parent===a.id && c.campaign===a.campaign && c.report===view.report_view_id,'BAD_REVISION');
  expect((await b('/api/run',edit)).card.id===c.id && revised.quota.used===2,'BAD_REPLAY');
  await b('/api/publish',{confirmed:true,post_id:c.id});
  const pair=await b('/api/report',{post_ids:[a.id,c.id]});
  expect(pair.rows.map(r=>r.valid_clicks).join(',')==='1,0','CROSS_COUNT');
  console.log('PASS: preserved copy, changed CTA, independent links 1/0, two debits and no duplicate.');
} catch(e) {
  console.error('Live integration failed:',/^[A-Z_]+$/.test(e.message)?e.message:e.name);process.exitCode=1;
} finally {
  console.log(store.get(`SELECT count(*) requests,sum(input_tokens) input,sum(cached_tokens) cached,sum(output_tokens) output,
    sum(estimate_cny) reference_cny,count(estimate_cny) priced FROM model_usage`));
  console.log(store.get("SELECT count(DISTINCT name) distinct_tools FROM tool_calls WHERE phase='tool.completed'"));
  await close();
}
