import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {openStore} from './store.js';
import {check,identifier,Problem} from './validation.js';
import {studio} from './studio.js';
import {reviewer,sampleMetrics} from './demo.js';

const assets=new Map([['/','text/html'],['/lumi.css','text/css'],['/views.js','text/javascript'],['/app.js','text/javascript'],
  ...[1,2,3].map(n=>['/p'+n+'.webp','image/webp'])]);

async function readBody(req) {
  check(req.headers['content-type']?.split(';')[0]==='application/json','JSON_REQUIRED',415);
  const chunks=[];
  let size=0;
  for await(const chunk of req) {
    size+=chunk.length;
    check(size<=32768,'PAYLOAD_TOO_LARGE',413);
    chunks.push(chunk);
  }
  let body;
  try { body=JSON.parse(Buffer.concat(chunks).toString()); } catch {throw new Problem('BAD_JSON');}
  check(body && typeof body==='object' && !Array.isArray(body));
  return body;
}
export function createLumi({file=':memory:',config={},transport,now,policy}={}) {
  const store=openStore(file,{now,policy});
  const review=reviewer(store);
  const agent=studio(store,{config,transport,consumeFault:review.consumeFault});
  const {get}=store;
  store.recover();
  const sweep=setInterval(()=>store.recover(),30000).unref();
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    const json=(data,status=200)=>res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(data));
    let shop;
    const send=(name,data)=>{
      if(res.destroyed || res.writableEnded) return;
      if(!res.headersSent) res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','X-Accel-Buffering':'no'});
      res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    try {
      const host=req.headers.host;
      check(/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host),'LOCAL_ONLY',403);
      const url=new URL(req.url,'http://'+host),path=url.pathname;
      const method=req.method,route=method+' '+path;
      if(method==='GET' && assets.has(path) && (path!=='/' || req.headers.accept?.includes('text/html'))) {
        const content=readFileSync(new URL('./public'+(path==='/'?'/index.html':path),import.meta.url));
        res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
        return res.writeHead(200,{'Content-Type':assets.get(path)+'; charset=utf-8'}).end(content);
      }
      if(path.startsWith('/r/') && ['GET','HEAD'].includes(method)) {
        const target=store.click(identifier(path.slice(3)),{agent:req.headers['user-agent']??'',address:req.socket.remoteAddress,
          preview:method==='HEAD'||/prefetch|preview/i.test(`${req.headers.purpose} ${req.headers['sec-purpose']}`),test:url.searchParams.get('test')==='1'});
        return res.writeHead(302,{Location:target}).end();
      }
      if(path.startsWith('/products/') && method==='GET') {
        const sample=store.productPage(path.slice(10));
        check(sample,'NOT_FOUND',404);
        return res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'}).end(`Sample product · ${sample[0]} · $${sample[1]}\n${sample[2]}`);
      }
      if(route==='GET /health') return json({ok:true,modelConfigured:!!config.key?.trim()});
      check(!req.headers.origin || req.headers.origin==='http://'+host,'SAME_ORIGIN_ONLY',403);
      const cookie=req.headers.cookie?.match(/(?:^|;\s*)lumi=([A-Za-z0-9_-]+)/)?.[1];
      if(route==='GET /' || route==='GET /api/session') {
        const owner=store.session(cookie,url.searchParams);
        if(cookie!==owner.session) res.setHeader('Set-Cookie',`lumi=${owner.session}; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`);
        const {v,demo}=review.current(owner);
        return json({signed_in:!!v.merchant,model_configured:!!config.key?.trim(),local_demo:true,demo,context_id:v.anonymous_id});
      }
      const body=method==='POST'?await readBody(req):{};
      const owner=cookie && get('SELECT * FROM visitor WHERE session=?',cookie);
      check(owner,'SESSION_REQUIRED',401);
      const {v,demo}=review.current(owner);
      if(req.headers['x-lumi-context']) check(req.headers['x-lumi-context']===v.anonymous_id,'CONTEXT_CHANGED',409);
      if(route==='POST /api/demo') return json(review.change(owner,body));
      if(route==='GET /api/demo/metrics') {
        check(demo || url.searchParams.get('sample')==='1','DEMO_ONLY',403);
        return json(sampleMetrics());
      }
      const workspace=id=>({...store.workspace(id),demo,context_id:v.anonymous_id});
      if(route==='POST /api/signup') return json(workspace(store.signup(v,body.name)));
      if(route==='POST /api/visible') return json(store.visible(v,body));
      shop=v.merchant;
      check(shop,'SIGNUP_REQUIRED',401);
      if(route==='GET /api/workspace') return json(workspace(shop));
      if(route==='GET /api/thread') return json(agent.thread(shop,identifier(url.searchParams.get('id'))));
      if(route==='POST /api/context/close') return json(store.closeContext(shop,body));
      if(route==='POST /api/publish') {
        check(body.confirmed===true,'CONFIRM_PUBLISH');
        return json(store.publish(shop,identifier(body.post_id)));
      }
      if(route==='POST /api/report') {
        check(!review.consumeFault(shop,'report'),'DEMO_REPORT_FAILURE',503);
        return json(store.report(shop,body));
      }
      if(route==='POST /api/demo-payment') {
        check(body.simulate===true,'DEMO_CONFIRMATION');
        const txid=identifier(body.transaction_id);
        if(!get("SELECT 1 FROM payment WHERE provider='demo' AND transaction_id=? AND shop=?",txid,shop))
          check(body.fail!==true && !review.consumeFault(shop,'payment'),'DEMO_PAYMENT_FAILURE',503);
        return json(store.payment(shop,txid,body.wall_token));
      }
      if(route==='GET /api/run') return json(agent.status(shop,identifier(url.searchParams.get('id'))));
      if(route==='POST /api/run') {
        const stream=(name,data)=>{
          send(name,data);
          // Explicit reviewer scenario: stop sending frames, never cancel or fake the actual job.
          if(name==='run.started' && data.mode==='deliver' && review.consumeFault(shop,'disconnect')) res.end();
        };
        const result=await agent.execute(shop,body,req.headers.accept==='text/event-stream'?stream:undefined);
        if(req.headers.accept==='text/event-stream') {
          if(res.writableEnded || res.destroyed) return;
          if(result.card) send('card.ready',result.card);
          send('run.result',result);
          return res.end();
        }
        return json(result);
      }
      throw new Problem('NOT_FOUND',404);
    } catch(err) {
      const known=err instanceof Problem;
      const data={error:known?err.message:'INTERNAL_ERROR'};
      if(known && err.message==='PRO_REQUIRED') data.wall=store.paywall(shop,'cross_campaign',err.detail);
      if(res.headersSent) {send('run.unknown',data);return res.end();}
      return json(data,known?err.status:500);
    }
  });
  server.on('close',()=>{clearInterval(sweep);store.db.close();});
  return {server,store};
}
export function envConfig() {
  return {key:process.env.LLM_API_KEY,base:process.env.LLM_BASE_URL || 'https://api.deepseek.com',model:process.env.LLM_MODEL || 'deepseek-flash'};
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const port=Number(process.env.PORT||3000);
  const {server}=createLumi({file:fileURLToPath(new URL('./lumi.sqlite',import.meta.url)),config:envConfig()});
  server.listen(port,'127.0.0.1',()=>console.log(`Lumi backend: http://127.0.0.1:${server.address().port} (local demo)`));
}
