import {check,identifier,Problem} from './validation.js';

const DAY=86400000;
// Shared by reports and chat; never trust client-supplied counts, plan or representative versions.
export function reporting({get,card,now,merchant,exposure}) {
  function lastPublished(shop,campaign) {
    const row=get(`SELECT id FROM post WHERE shop=? AND campaign=? AND confirmed=1
      ORDER BY confirmedAt DESC,confirmation_order DESC LIMIT 1`,shop,campaign);
    check(row,'NO_PUBLISHED_VERSION',409);
    return card(shop,row.id);
  }
  function select(shop,{post_ids,campaign_ids}) {
    check((post_ids!=null)!==(campaign_ids!=null));
    let posts,campaigns;
    if(campaign_ids!=null) {
      check(Array.isArray(campaign_ids) && campaign_ids.length===2,'SELECT_TWO_CAMPAIGNS');
      campaigns=[...new Set(campaign_ids.map(identifier))];
      check(campaigns.length===2,'SELECT_TWO_CAMPAIGNS');
    } else {
      check(Array.isArray(post_ids) && post_ids.length>0 && post_ids.length<=20);
      posts=[...new Set(post_ids.map(identifier))].map(id=>card(shop,id));
      campaigns=[...new Set(posts.map(p=>p.campaign))];
    }
    if(campaigns.length>1) {
      check(campaigns.length===2,'SELECT_TWO_CAMPAIGNS');
      posts=campaigns.map(c=>lastPublished(shop,c));
      if(merchant(shop).plan!=='Pro') throw new Problem('PRO_REQUIRED',403,{campaigns});
    }
    check(posts.every(p=>p.confirmed),'NOT_PUBLISHED',409);
    return {posts,campaigns};
  }
  function snapshot(shop,selection) {
    const {posts,campaigns}=select(shop,selection);
    const asOf=now(shop),comparison=campaigns.length===2;
    const report_type=comparison?'comparison':posts.length===1?'single':'versions';
    const rows=posts.map(p=>{
      const start=p.confirmedAt;
      const end=comparison?Math.min(start+DAY,asOf):asOf;
      const {valid_clicks}=get(`SELECT count(*) valid_clicks FROM click WHERE shop=? AND post=?
        AND valid=1 AND test=0 AND at>=? AND at<=? AND (? IS NULL OR at<?)`,
        shop,p.id,start,asOf,comparison?start+DAY:null,start+DAY);
      return {post_id:p.id,campaign_id:p.campaign,version:p.version,confirmed_at:start,sample_history:p.sample_history,
        start,end,observed_ms:Math.max(0,end-start),full_window:comparison?asOf>=start+DAY:null,
        valid_clicks,short_path:p.short_path,is_test:!!merchant(shop).is_test};
    });
    return {as_of:asOf,rows,report_type,campaign_ids:campaigns};
  }
  function report(shop,selection) {
    const data=snapshot(shop,selection);
    const ids=data.rows.map(row=>row.post_id);
    const props={report_type:data.report_type,post_id:ids.length===1?ids[0]:null,campaign_ids:data.campaign_ids,post_ids:ids};
    if(selection.resume_view_id!=null) {
      const id=identifier(selection.resume_view_id);
      const prior=get(`SELECT props FROM exposure WHERE shop=? AND id=? AND kind='report_viewed' AND visibleAt IS NOT NULL`,shop,id);
      check(data.report_type==='single' && prior && JSON.parse(prior.props).post_id===ids[0] &&
        !get("SELECT 1 FROM closed_context WHERE shop=? AND kind='report' AND ref=?",shop,id) &&
        !get('SELECT 1 FROM post WHERE shop=? AND report=?',shop,id),'BAD_ORIGIN',409);
      return {...data,view_token:id};
    }
    return {...data,view_token:exposure(shop,'report_viewed',props)};
  }
  return {snapshot,report};
}
