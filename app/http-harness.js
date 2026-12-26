import {once} from 'node:events';
import {createLumi} from './server.js';
import {randomUUID} from 'node:crypto';
export async function startHarness(options) {
  const {server,store}=createLumi(options);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  function browser() {
    let cookie='';
    return async (path,data,stream=false)=>{
      const headers={cookie,accept:stream?'text/event-stream':'application/json'};
      if(data) headers['content-type']='application/json';
      const res=await fetch(base+path,{method:data?'POST':'GET',headers,body:JSON.stringify(data)});
      if(res.headers.has('set-cookie')) cookie=res.headers.get('set-cookie').split(';')[0];
      if(res.headers.get('content-type')?.includes('text/event-stream')) {
        const frames=(await res.text()).trim().split('\n\n').map(line=>{
          const [type,value]=line.split('\n');
          return {name:type.slice(7),data:JSON.parse(value.slice(6))};
        });
        return {frames,...frames.at(-1).data};
      }
      const result=await res.json();
      return res.ok?result:{http:res.status,...result};
    };
  }
  async function close(){server.close();await once(server,'close');}
  return {browser,store,base,close};
}
export function request(extra={}) {
  return {mode:'deliver',confirm_credit:true,request_id:randomUUID(),thread:randomUUID(),product_id:'p1',message:'Promote this candle for slow evenings.',...extra};
}
