// Opt-in browser checks. Runs against an ephemeral localhost service with a fresh in-memory DB.
// Supply Playwright via NODE_PATH, or install separately. Only --live loads the real provider.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {startHarness} from './http-harness.js';
import {envConfig} from './server.js';
const {chromium}=createRequire(import.meta.url)('playwright');
const live=process.argv.includes('--live');
const config=live?envConfig():{};
if(live&&(!config.key?.trim()||new URL(config.base).origin!=='https://api.deepseek.com'))throw Error('Configure DeepSeek for live mode');
const {base,close,store}=await startHarness({config});
let browser,page;
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:940},permissions:['clipboard-read','clipboard-write']});
  page=await context.newPage();page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message,e.stack?.split('\n')[1]);});
  const el=a=>page.locator(`[data-act="${a}"]`).first(),act=a=>el(a).click();
  const wait=async selector=>page.locator(selector).first().waitFor({timeout:75000});
  const eventCount=name=>store.get('SELECT count(*) n FROM events WHERE name=?',name).n;
  const waitFor=async (predicate,ms=6000)=>{const until=Date.now()+ms;while(Date.now()<until){if(predicate())return;await new Promise(resolve=>setTimeout(resolve,40));}throw Error('Expected DB state not reached');};
  const checkWidth=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const shot=async name=>{if(process.env.LUMI_SHOTS)await page.screenshot({path:process.env.LUMI_SHOTS+'/'+name+'.png'});};
  const scene=async id=>{await act('demo');await act('scene:'+id);await page.locator('#modal').waitFor({state:'hidden'});};
  const rows=()=>store.all('SELECT * FROM post ORDER BY rowid');
  const used=()=>store.get("SELECT count(*) n FROM generation_requests WHERE status='succeeded'").n;
  const checkAnswer=async()=>{
    const answer=page.locator('.thread .guide .message').last();
    const visible=await answer.evaluate(el=>{
      const top=el.getBoundingClientRect().top,thread=el.closest('.thread').getBoundingClientRect();
      return top>=Math.max(0,thread.top)-1 && top<Math.min(innerHeight,thread.bottom)-12;
    });
    const text=await answer.innerText();
    console.log('Consultation words / start visible:',text.trim().split(/\s+/).length,visible);
    assert.ok(visible);assert.doesNotMatch(text,/milliseconds|\d+\s*ms\b|authoriz|request_id/i);
  };
  const ask=async message=>{
    await page.fill('#ask',message);await act('send');
    await page.waitForFunction(()=>document.querySelector('.thread .guide .message')&&!document.querySelector('#ask')?.disabled||document.querySelector('[data-act="retry"]'),null,{timeout:75000});
    assert.equal(await el('retry').count(),0);
    await checkAnswer();
    const completed=store.all("SELECT name,summary FROM tool_calls WHERE phase='tool.completed' AND request_id=(SELECT id FROM runs ORDER BY rowid DESC LIMIT 1) ORDER BY rowid");
    const details=page.locator('.thread .guide').last().locator('.steps details');
    assert.equal(await details.count(),completed.length);
    for(const [i,tool] of completed.entries()) {
      const row=details.nth(i);
      await row.locator('summary').click();assert.equal(await row.locator('code').innerText(),tool.name);
      assert.ok((await row.locator('small').innerText()).includes(JSON.parse(tool.summary).source));
    }
  };
  const delivery=async action=>{
    await act(action);await wait('[data-act="posted"],[data-act="recover"],[data-act="retry"]');
    assert.equal(await el('posted').count(),1);
  };
  await page.goto(base+'/?utm_source=ig&utm_campaign=browser');
  await waitFor(()=>eventCount('landing_viewed')===1);await shot('landing');
  await page.locator('#signup input').fill('Ember');await page.locator('#signup button').click();
  await el('select:0').waitFor();await shot('catalog');await act('select:0');
  await page.fill('#ask','Keep this draft');await act('campaigns');await wait('.listing');await act('studio');
  assert.equal(await page.inputValue('#ask'),'Keep this draft');
  console.log('PASS landing → registration → product → draft restored',browser.version());
  if(live){
    await ask('Check the product notes and customer reviews. What did buyers like? I want a calm Story for quiet evenings.');
    assert.equal(used(),0);await shot('chat');
    await delivery('generate:new');await shot('card');
    const [a]=rows();assert.equal(used(),1);assert.equal(a.confirmed,0);
    for(const [k,value] of [['text',a.headline+'\n'+a.body],['cta',a.cta],['link',base+'/r/'+a.link]]){
      await act('copy:'+k);await page.waitForFunction(k=>document.querySelector(`[data-act="copy:${k}"]`).classList.contains('copied'),k);
      assert.equal((await page.evaluate(()=>navigator.clipboard.readText())).replaceAll('\r\n','\n'),value);
    }
    assert.equal(eventCount('publish_confirmed'),0);
    await act('posted');await waitFor(()=>eventCount('report_viewed')===1);
    const visitor=await context.newPage();await visitor.goto(base+'/r/'+a.link);assert.equal(visitor.url(),base+'/products/p1');await visitor.close();
    await page.bringToFront();await act('refreshReport');await wait('.panel .stat');
    await page.waitForFunction(()=>document.querySelector('.panel .stat')?.innerText.startsWith('1 '));
    assert.equal(eventCount('report_viewed'),1);
    await page.reload();await wait('.panel .stat');await waitFor(()=>eventCount('report_viewed')===2);
    assert.match(await page.innerText('.panel .stat'),/^1 link click/);await shot('report');
    await act('drawer');await ask('Read the saved Story and check its tracked clicks. What was the sticker text and how many valid clicks did it get?');
    assert.equal(used(),1);await shot('review');
    await delivery('generate:cta');await shot('rewrite');
    const b=rows()[1];assert.equal(b.parent,a.id);assert.equal(b.campaign,a.campaign);assert.ok(b.report);
    assert.equal(b.headline,a.headline);assert.equal(b.body,a.body);assert.notEqual(b.cta,a.cta);assert.notEqual(b.link,a.link);assert.equal(used(),2);
    await act('inspect:'+a.id);assert.ok((await page.innerText('#modal')).includes(a.link));await act('copy:link:'+a.id);await act('close');
    assert.ok(!(await page.innerText('#post-note')).includes('Link copied'));
    await act('posted');await waitFor(()=>eventCount('report_viewed')===3);
    assert.match(await page.innerText('.panel .stat'),/^0 link clicks/);assert.equal(eventCount('publish_confirmed'),2);
    await act('campaigns');await wait('.history');await checkWidth();await shot('history');
    const tools=store.all("SELECT DISTINCT name FROM tool_calls WHERE phase='tool.completed'").map(r=>r.name);
    console.log('PASS real AI, clipboard, two confirmations, local redirect 1/0, CTA-only, independent links, debits',used(),tools);
    assert.ok(tools.length>=3);
    await scene('interrupted');await waitFor(()=>eventCount('report_viewed')===4);
    await act('generate:cta');await wait('[data-act="recover"]');
    await waitFor(()=>eventCount('generation_finished')===3,75000);
    await act('recover');await el('posted').waitFor();
    assert.equal(used(),3);assert.equal(eventCount('generation_finished'),3);
    await page.reload();await el('posted').waitFor();assert.equal(used(),3);
    console.log('PASS interrupted real SSE → original request recovered → reload without duplicate');
  } else {
    await page.getByRole('button',{name:'Lumi home'}).click();await wait('.products');
    for(const [width,height] of [[1440,940],[390,844]]){
      await page.setViewportSize({width,height});await checkWidth();
      const offsets=await page.locator('.product .square').evaluateAll(nodes=>nodes.map(node=>{
        const box=node.getBoundingClientRect(),icon=node.querySelector('svg').getBoundingClientRect();
        return Math.max(Math.abs(box.left+box.width/2-icon.left-icon.width/2),Math.abs(box.top+box.height/2-icon.top-icon.height/2));
      }));
      assert.equal(offsets.length,3);assert.ok(offsets.every(px=>px<=1));console.log('Arrow center offsets',width,offsets);
    }
    await page.setViewportSize({width:1440,height:940});
    await act('campaigns');await wait('.listing');await act('home');await act('studio');
    assert.equal(await page.inputValue('#ask'),'Keep this draft');
    await act('prompt:goal');assert.equal(await page.inputValue('#ask'),'Keep this draft');
    let attempts=0;
    const abortRun=route=>{attempts++;return route.abort('internetdisconnected');};
    await page.route('**/api/run',abortRun);
    const missing=async action=>{
      await act(action);await act('recover');await act('reloadWorkspace');
    };
    await missing('send');await wait('#ask');assert.equal(await page.inputValue('#ask'),'Keep this draft');
    await act('campaigns');await wait('.listing');await act('studio');
    assert.equal(attempts,1);assert.equal(used(),0);
    const stale=await context.newPage();await stale.goto(base+'/');await stale.locator('[data-act="select:0"]').waitFor();
    await page.bringToFront();await scene('review');await wait('.panel .stat');await shot('demo');await checkWidth();
    await act('home');await wait('.products');await act('studio');await wait('.panel .stat');
    await act('drawer');await page.fill('#ask','Draft in review');await act('prompt:clicks');
    assert.equal(await page.inputValue('#ask'),'Draft in review');await page.fill('#ask','');
    await missing('generate:cta');await wait('.panel .stat');
    await act('campaigns');await wait('.listing');await act('studio');await act('demo');await act('close');
    assert.equal(attempts,2);assert.equal(used(),0);await page.unroute('**/api/run',abortRun);
    console.log('PASS both draft guards; pre-send abort on chat & delivery → workspace, navigation, no resend');
    await stale.bringToFront();await stale.locator('[data-act="select:0"]').click();await stale.fill('#ask','Do not send this to the demo store.');
    const denied=stale.waitForResponse(r=>r.url()===base+'/api/run');await stale.locator('[data-act="send"]').click();
    const response=await denied;assert.equal(response.status(),409);assert.equal((await response.json()).error,'CONTEXT_CHANGED');
    await stale.getByText('Workspace changed. Reload this tab.').waitFor();assert.equal(store.get('SELECT count(*) n FROM runs').n,0);
    await stale.close();await page.bringToFront();console.log('PASS stale browser tab blocked after switching demo stores');
    await waitFor(()=>eventCount('report_viewed')===1);
    await act('drawer');await page.fill('#ask','Unsent requirement');await act('drawer');await act('generate:cta');
    assert.equal(await page.inputValue('#ask'),'Unsent requirement');assert.equal(eventCount('generation_finished'),0);
    await page.fill('#ask','');await act('full');await wait('#modal-title');assert.equal(eventCount('generation_finished'),0);await act('close');
    await act('demo');await act('metrics');await wait('.three');await shot('metrics');await page.locator('main [data-act="return"]').click();await wait('#ask');
    assert.equal(eventCount('report_viewed'),1);
    await act('simulate');await page.waitForFunction(()=>document.querySelector('.panel .stat')?.innerText.startsWith('19 '));
    await act('nextDay');await page.getByText('Since posting · 50h').waitFor();assert.equal(eventCount('report_viewed'),1);
    await scene('read_error');await wait('[data-act="reload"]');assert.equal(await page.locator('.panel .stat').count(),0);
    await act('reload');await wait('.panel .stat');await waitFor(()=>eventCount('report_viewed')===2);
    await scene('failure');await waitFor(()=>eventCount('report_viewed')===3);await act('generate:cta');await wait('[data-act="retry"]');
    assert.equal(used(),0);assert.equal(store.get('SELECT error FROM runs').error,'DEMO_DELIVERY_FAILURE');
    await scene('interrupted');await waitFor(()=>eventCount('report_viewed')===4);await act('generate:cta');await wait('[data-act="recover"]');
    await act('recover');await wait('[data-act="retry"]');assert.equal(eventCount('generation_finished'),2);
    await scene('exhausted');await waitFor(()=>eventCount('report_viewed')===5);await act('generate:cta');await waitFor(()=>eventCount('paywall_viewed')===1);
    await act('decline');await wait('#billing-error:not([hidden])');assert.equal(eventCount('payment_succeeded'),0);
    await act('upgrade:quota');await waitFor(()=>eventCount('payment_succeeded')===1);await page.getByText('95 of 100 left').waitFor();
    assert.equal(eventCount('generation_finished'),3);assert.equal(eventCount('report_viewed'),5);
    await scene('pro_limit');await waitFor(()=>eventCount('report_viewed')===6);await act('generate:cta');await wait('#modal-title');
    assert.equal(await el('upgrade:quota').count(),0);await act('close');
    await scene('returning');await wait('.choose');
    for(let i=0;i<2;i++)await page.locator('.choose input').nth(i).check();
    await act('compare');await waitFor(()=>eventCount('paywall_viewed')===2);await act('close');
    assert.equal(await page.locator('.choose input:checked').count(),2);await act('compare');await waitFor(()=>eventCount('paywall_viewed')===3);
    await act('upgrade:cross_campaign');await wait('.compare-grid');await waitFor(()=>eventCount('report_viewed')===7);
    assert.match(await page.innerText('.compare-grid'),/In progress/);await shot('compare');
    await page.setViewportSize({width:390,height:844});await checkWidth();await shot('mobile-compare');
    await page.locator('.compare-grid button').first().click();await wait('.panel .stat');await checkWidth();await shot('mobile-report');
    await act('zoom');await wait('#modal .story');await act('close');await act('campaigns');await wait('.history');await checkWidth();
    await page.locator('[data-act^="rewrite:"]').first().click();await wait('#ask');await page.fill('#ask','Direct edit');
    await act('campaigns');await wait('.listing');await act('studio');assert.equal(await page.inputValue('#ask'),'Direct edit');
    await scene('unpublished');await wait('[data-act="posted"]');await checkWidth();await shot('mobile-card');
    await context.clearPermissions();await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
    await act('copy:link');await wait('.fallback');assert.match(await page.inputValue('.fallback'),/\/r\//);await act('close');
    assert.equal(eventCount('publish_confirmed'),0);
    await scene('first_visit');await wait('#signup');await checkWidth();await shot('mobile-landing');
    console.log('PASS visibility, faults, interrupted reader, both walls and upgrade, Pro reset, compare, 390px and manual clipboard');
  }
  assert.deepEqual(errors,[]);
} catch(e){console.error(e.message,e.stack?.split('\n').slice(1,3),await page?.locator('body').innerText().then(t=>t.slice(-520)).catch(()=>''));process.exitCode=1;}
finally{
  console.log(store.get('SELECT count(*) calls,sum(input_tokens) input,sum(cached_tokens) cached,sum(output_tokens) output,sum(estimate_cny) reference_cny FROM model_usage'));
  console.log(store.all('SELECT status,mode,error FROM runs'));
  console.log('Card rejections',store.all('SELECT round,reason,field,retry FROM card_rejections'));
  console.log('Repair usage',store.get(`SELECT count(*) calls,sum(estimate_cny) cny FROM model_usage m JOIN card_rejections c
    ON c.shop=m.shop AND c.request_id=m.request_id AND c.retry=1 AND c.round+1=m.round`));
  await browser?.close();await close();
}
