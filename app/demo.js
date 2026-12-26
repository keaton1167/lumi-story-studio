// Local reviewer controls only. A scene never edits or replaces the original visitor.
import {uid,token} from './store.js';
import {check} from './validation.js';

const hour=3600000;
const stories=[
  ['p2','Garden notes','A little green.','A fresh fig note for your room.','Explore Fig Leaf'],
  ['p1','Slow evenings','A quieter evening.','Amber and cedar for slow evenings.','Learn more'],
  ['p3','Morning rituals','Take it slow.','A hand-glazed cup for morning coffee.','See the glaze'],
  ['p2','Green notes','Fresh and green','Make room for fig leaf mist.','Find your scent'],
  ['p1','Reading ritual','One more chapter','Amber and cedar for your reading nook.','Browse candles']
];
export function reviewer(store) {
  const {now,tx,get,run}=store;
  function seed(v,scene) {
    const shop=store.signup(v,'Ember & Co. · Sample',{seed:true});
    const opening={last:4,pro_limit:100,exhausted:5}[scene];
    const count=scene==='empty'?0:['review','failure','interrupted','read_error'].includes(scene)?1:2;
    if(['pro','pro_limit'].includes(scene)) run("UPDATE shop SET plan='Pro' WHERE id=?",shop);
    const asOf=now(),period=store.quota(shop).period;
    const monthStart=Date.parse(period+'-01T00:00:00Z');
    for(let i=0;i<count;i++) {
      const [product,goal,title,body,cta]=stories[count===1?1:i];
      const campaign=uid(),post=uid(),historic=asOf-(count-1-i)*24*hour-(count===1?26:2)*hour;
      const at=opening?Math.max(monthStart,historic):historic;
      if(i===0) run('UPDATE shop SET registered=? WHERE id=?',at,shop);
      const published=!(scene==='unpublished' && i===count-1);
      run('INSERT INTO campaign VALUES(?,?,?,?,?)',shop,campaign,product,goal,at);
      run(`INSERT INTO post(shop,id,campaign,product,version,headline,body,cta,link,created,confirmed,confirmedAt,confirmation_order)
        VALUES(?,?,?,?,1,?,?,?,?,?,?,?,?)`,shop,post,campaign,product,title,body,cta,token(9),at,+published,published?at:null,published?i+1:null);
      // Synthetic opening usage is explicit, not fabricated successful Agent runs or A11 events.
      run('INSERT INTO sample_history VALUES(?,?,?)',post,shop,new Date(at).toISOString().slice(0,7));
      if(published && scene!=='zero') {
        const clicks=count===1?18:i+2;
        for(let k=1;k<=clicks;k++) run(`INSERT INTO click VALUES(?,?,?,?,?,1,0,'sample_history')`,uid(),shop,post,Math.min(asOf,at+k*60000),uid());
      }
    }
    run('INSERT INTO demo_clock(shop,opening,period) VALUES(?,?,?)',shop,opening?opening-count:0,period);
  }
  function current(owner) {
    const scene=get('SELECT * FROM demo_session WHERE owner=?',owner.session);
    if(!scene) return {v:owner,demo:null};
    return {v:get('SELECT * FROM visitor WHERE session=?',scene.active),demo:{scene:scene.scene,fault:scene.fault}};
  }
  function change(owner,body) {
    return tx(()=>{
      const {v,demo}=current(owner);
      if(['next_day','click'].includes(body.action)) {
        const shop=v.merchant;
        check(demo && shop,'DEMO_ONLY',403);
        check(!get("SELECT 1 FROM runs WHERE shop=? AND status='running'",shop),'TASK_BUSY',409);
        if(body.action==='next_day') {
          run('INSERT OR IGNORE INTO demo_clock(shop,period) VALUES(?,?)',shop,store.quota(shop).period);
          run('UPDATE demo_clock SET days=days+1 WHERE shop=?',shop);
        } else {
          check(typeof body.post_id==='string');
          const p=store.card(shop,body.post_id);
          check(p.confirmed,'NOT_PUBLISHED',409);
          run(`INSERT INTO click VALUES(?,?,?,?,?,1,0,'sample_history')`,uid(),shop,p.id,store.clock(shop),uid());
        }
      } else if(body.action==='fault') {
        check(demo && v.merchant,'DEMO_ONLY',403);
        check(['delivery','report','payment',null].includes(body.fault));
        run('UPDATE demo_session SET fault=? WHERE owner=?',body.fault,owner.session);
      } else {
        check(['open','reset','exit'].includes(body.action));
        if(v.merchant) check(!get("SELECT 1 FROM runs WHERE shop=? AND status='running'",v.merchant),'TASK_BUSY',409);
        if(body.action==='exit') run('DELETE FROM demo_session WHERE owner=?',owner.session);
        else {
          const scene=body.action==='reset'?demo?.scene:body.scene;
          check(['first_visit','returning','zero','unpublished','exhausted','last','pro','pro_limit','empty','review','failure','interrupted','read_error'].includes(scene),'INVALID_SCENE');
          const fresh=store.session(null,new URLSearchParams());
          if(scene!=='first_visit') seed(fresh,scene);
          run(`INSERT INTO demo_session(owner,active,scene) VALUES(?,?,?)
            ON CONFLICT(owner) DO UPDATE SET active=excluded.active,scene=excluded.scene,fault=NULL`,owner.session,fresh.session,scene);
          const fault={failure:'delivery',interrupted:'disconnect',read_error:'report'}[scene];
          if(fault) run('UPDATE demo_session SET fault=? WHERE owner=?',fault,owner.session);
        }
      }
      const state=current(owner);
      return {demo:state.demo,signed_in:!!state.v.merchant};
    });
  }
  function consumeFault(shop,kind) {
    return !!run(`UPDATE demo_session SET fault=NULL WHERE fault=? AND active=(SELECT session FROM visitor WHERE merchant=?)`,kind,shop).changes;
  }
  return {current,change,consumeFault};
}

// Static illustration only. No merchant data, tokens, real receipts or live metrics are exposed.
export function sampleMetrics() {
  return {is_sample:true,label:'Sample data',window_hours:168,
    m1:{numerator:24,denominator:120,pending:36,rate:.2,target:.25,next:'revise',min_mature:100,pause_below:.15},
    m2:{first_paid:100,target:100,ig:60,email:40,registrations:4000,sources:['ig','email']},
    m3:{numerator:42,denominator:70,pending:30,rate:.6,target:.6}};
}
