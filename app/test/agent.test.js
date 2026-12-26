import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, toolsFor } from '../test-fixture.js';
import { runAgent } from '../agent.js';

const config = { key:'offline', model:'offline', base:'https://example.invalid' };
const delta = (delta, finish_reason=null) => ({choices:[{delta, finish_reason}]});
const tool = (index, name, args) => ({index, ...(name && {id:'id'+index}), function:{name, arguments:args}});
function stream(frames, done=true) {
  const str = frames.map(f=>'data: '+JSON.stringify(f)+'\r\n\r\n').join('')+(done?'data: [DONE]\n\n':'');
  const bytes = new TextEncoder().encode(str);
  return new Response(new ReadableStream({start(c){
    for (let i=0; i<bytes.length; i+=3) c.enqueue(bytes.slice(i,i+3));
    c.close();
  }}));
}
function setup(t) {
  const db = fixture();
  t.after(()=>db.close());
  return {config, registry:toolsFor(db,'demo','p1','v1'),history:[{role:'user',content:'What worked?'}]};
}
test('M01: interleaved streamed calls -> SQLite results by id -> text and usage', async t=>{
  const options = setup(t), events=[], meters=[];
  const result=await runAgent({...options,emit:(...a)=>events.push(a),usage:m=>meters.push(m),transport:async(_,req)=>{
    const {messages,tool_choice}=JSON.parse(req.body);
    assert.equal(tool_choice,'auto');
    if(messages.length===1) return stream([
      delta({tool_calls:[tool(0,'get_product_details','{"product_'),tool(1,'get_campaign_performance','{"post_')]}),
      delta({tool_calls:[tool(1,'','id":"v1"}'),tool(0,'','id":"p1"}')]} ,'tool_calls'),{choices:[],usage:{prompt_tokens:12}}]);
    assert.equal(messages[2].tool_call_id,'id0');
    assert.equal(JSON.parse(messages[2].content)[0].price_usd,32);
    assert.equal(messages[3].tool_call_id,'id1');
    assert.equal(JSON.parse(messages[3].content)[0].valid_clicks,1);
    return stream([delta({reasoning_content:'private'}),delta({content:'一'}),delta({content:'次'},'stop')]);
  }});
  assert.equal(result.text,'一次');
  assert.equal(meters[0].usage.prompt_tokens,12);
  assert.equal(meters[1].usage,null);
  assert.equal(JSON.stringify(events).includes('private'),false);
  assert.equal(events.filter(([event])=>event==='tool.completed').length,2);
});
test('M01: zero-tool answer carries history into the next turn', async t=>{
  const options=setup(t);
  const first=await runAgent({...options,transport:async()=>stream([delta({content:'Ready'},'stop')])});
  let last;
  const next=await runAgent({...options,usage:m=>{last=m.usage;},history:[...first.messages,{role:'user',content:'More?'}],transport:async(_,req)=>{
    assert.equal(JSON.parse(req.body).messages[1].content,'Ready');
    return stream([delta({content:'Next'}),{...delta({},'stop'),usage:{prompt_tokens:22,completion_tokens:1}}]);
  }});
  assert.equal(next.text,'Next');
  assert.equal(last.prompt_tokens,22);
});
test('M01: wrong resource, unknown tool and malformed arguments rejected',async t=>{
  const options=setup(t);
  for (const [name,args,reason] of [['get_customer_reviews','{"product_id":"wrong"}',/BAD_TOOL_ARGS/],['issue_link','{}',/BAD_TOOL_CALL/],['get_post_version','{',SyntaxError]]) {
    await assert.rejects(runAgent({...options,transport:async()=>stream([delta({tool_calls:[tool(0,name,args)]},'tool_calls')])}),reason);
  }
});
test('M01: timeout / truncated response / rate limit never become an answer',async t=>{
  const options=setup(t);
  await assert.rejects(runAgent({...options,transport:async()=>stream([delta({content:'draft'},'stop')],false)}),/INCOMPLETE_STREAM/);
  await assert.rejects(runAgent({...options,transport:async()=>new Response(null,{status:429})}),/MODEL_HTTP_429/);
  await assert.rejects(runAgent({...options,signal:AbortSignal.abort(new Error('timeout')),transport:async(_,req)=>req.signal.throwIfAborted()}),/timeout/);
});
test('read tools isolate unowned posts and reviews',t=>{
  const {registry}=setup(t);
  assert.equal(registry.get_customer_reviews.execute({product_id:'p1'}).length,2);
  assert.equal(registry.get_post_version.execute({post_id:'v1'})[0].cta,'Learn more');
  const db=fixture(); t.after(()=>db.close());
  const other=toolsFor(db,'other','p1','v1');
  assert.throws(()=>other.get_campaign_performance.execute({post_id:'v1'}),/POST_UNAVAILABLE/);
  assert.equal(other.get_customer_reviews.execute({product_id:'p1'}).length,0);
});
